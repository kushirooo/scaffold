import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { startOfDayInTimeZone } from '../common/date.js';
import { EmailService } from '../email/email.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  CLAIM_LEASE_MS,
  DAILY_EMAIL_CAP,
  SENDER_BATCH,
  failureOutcome,
  lastErrorOf,
} from './email-delivery-rules.js';

export interface SenderOptions {
  /** Defaults to the current time. */
  now?: Date;
  /** Only these outbox rows. Tests use it to stay in scope. */
  outboxIds?: readonly string[];
  /** Defaults to 400 emails per `APP_TIMEZONE` day. */
  dailyCap?: number;
}

export interface SenderResult {
  sent: number;
  /** Failed for good: a permanent error, or the 5th attempt. */
  failed: number;
  /** Failed and queued for another try. */
  retrying: number;
  /** The daily cap stopped the run. */
  capped: boolean;
}

/**
 * Second half of the `notification-emails` job (contract 4.10): sends queued
 * outbox rows through `EmailService`.
 *
 * A row is claimed before it is sent: a conditional update pushes
 * `nextAttemptAt` ten minutes ahead, and only the run whose update changed the
 * row sends it. Two instances therefore never send the same row. The row then
 * gets its real result. Bodies, addresses and tokens are never logged.
 */
@Injectable()
export class EmailOutboxSender {
  private readonly logger = new Logger(EmailOutboxSender.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailService,
    private readonly config: ConfigService,
  ) {}

  async run(
    signal?: AbortSignal,
    options: SenderOptions = {},
  ): Promise<SenderResult> {
    const now = options.now ?? new Date();
    const cap = options.dailyCap ?? DAILY_EMAIL_CAP;
    const result: SenderResult = {
      sent: 0,
      failed: 0,
      retrying: 0,
      capped: false,
    };
    const dayStart = startOfDayInTimeZone(
      this.config.getOrThrow<string>('APP_TIMEZONE'),
      now,
    );
    const due = {
      status: 'QUEUED' as const,
      nextAttemptAt: { lte: now },
      ...(options.outboxIds === undefined
        ? {}
        : { id: { in: [...options.outboxIds] } }),
    };

    const rows = await this.prisma.emailOutbox.findMany({
      where: due,
      orderBy: [{ nextAttemptAt: 'asc' }, { id: 'asc' }],
      take: SENDER_BATCH,
      select: {
        id: true,
        toEmail: true,
        subject: true,
        textBody: true,
        htmlBody: true,
        attempts: true,
      },
    });

    for (const row of rows) {
      if (signal?.aborted) {
        break;
      }
      try {
        // Checked before every send, so another run cannot push the day past
        // the cap between two of ours.
        const sentToday = await this.prisma.emailOutbox.count({
          where: { status: 'SENT', sentAt: { gte: dayStart } },
        });
        if (sentToday >= cap) {
          result.capped = true;
          break;
        }

        const claimed = await this.prisma.emailOutbox.updateMany({
          where: { id: row.id, status: 'QUEUED', nextAttemptAt: { lte: now } },
          data: { nextAttemptAt: new Date(now.getTime() + CLAIM_LEASE_MS) },
        });
        if (claimed.count === 0) {
          continue;
        }

        try {
          await this.email.send({
            to: row.toEmail,
            subject: row.subject,
            text: row.textBody,
            html: row.htmlBody,
          });
        } catch (error) {
          await this.recordFailure(row.id, row.attempts, error, now, result);
          continue;
        }
        await this.prisma.emailOutbox.update({
          where: { id: row.id },
          data: { status: 'SENT', sentAt: now, lastError: null },
        });
        result.sent += 1;
      } catch (error) {
        // A database problem on one row must not stop the rest. The claim
        // lease brings the row back after ten minutes.
        this.logger.error({
          event: 'email_sender_failed',
          outboxId: row.id,
          error: error instanceof Error ? error.name : typeof error,
        });
      }
    }
    return result;
  }

  private async recordFailure(
    id: string,
    previousAttempts: number,
    error: unknown,
    now: Date,
    result: SenderResult,
  ): Promise<void> {
    const outcome = failureOutcome(error, previousAttempts, now);
    await this.prisma.emailOutbox.update({
      where: { id },
      data: {
        status: outcome.status,
        attempts: outcome.attempts,
        lastError: lastErrorOf(error),
        ...(outcome.status === 'QUEUED'
          ? { nextAttemptAt: outcome.nextAttemptAt }
          : { nextAttemptAt: now }),
      },
    });
    if (outcome.status === 'FAILED') {
      result.failed += 1;
    } else {
      result.retrying += 1;
    }
    this.logger.warn({
      event: 'email_send_failed',
      outboxId: id,
      attempts: outcome.attempts,
      final: outcome.status === 'FAILED',
      error: error instanceof Error ? error.name : typeof error,
    });
  }
}
