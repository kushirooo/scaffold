import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { startOfDayInTimeZone } from '../common/date.js';
import { EmailService } from '../email/email.service.js';
import type { EmailTopic } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  CLAIM_LEASE_MS,
  DAILY_EMAIL_CAP,
  SENDER_BATCH,
  SKIPPED_RECIPIENT_ERROR,
  failureOutcome,
  lastErrorOf,
} from './email-delivery-rules.js';
import { isTopicEnabled } from './email-topics.js';

export interface SenderOptions {
  /**
   * Tests fix the clock with a date. By default every step reads the clock at
   * that moment, so a long run never stamps a claim or `sentAt` with the time
   * the run started.
   */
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
  /** Failed for good because the recipient is gone, inactive or opted out. */
  skipped: number;
  /** An OAuth token failure stopped the run (the row keeps its attempts). */
  tokenFailure: boolean;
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
    const clock = (): Date => options.now ?? new Date();
    const cap = options.dailyCap ?? DAILY_EMAIL_CAP;
    const timeZone = this.config.getOrThrow<string>('APP_TIMEZONE');
    const result: SenderResult = {
      sent: 0,
      failed: 0,
      retrying: 0,
      capped: false,
      skipped: 0,
      tokenFailure: false,
    };

    const rows = await this.prisma.emailOutbox.findMany({
      where: {
        status: 'QUEUED',
        nextAttemptAt: { lte: clock() },
        ...(options.outboxIds === undefined
          ? {}
          : { id: { in: [...options.outboxIds] } }),
      },
      orderBy: [{ nextAttemptAt: 'asc' }, { id: 'asc' }],
      take: SENDER_BATCH,
      select: {
        id: true,
        userId: true,
        topic: true,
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
          where: {
            status: 'SENT',
            sentAt: { gte: startOfDayInTimeZone(timeZone, clock()) },
          },
        });
        if (sentToday >= cap) {
          result.capped = true;
          break;
        }

        const claimTime = clock();
        const claimed = await this.prisma.emailOutbox.updateMany({
          where: {
            id: row.id,
            status: 'QUEUED',
            nextAttemptAt: { lte: claimTime },
          },
          data: {
            nextAttemptAt: new Date(claimTime.getTime() + CLAIM_LEASE_MS),
          },
        });
        if (claimed.count === 0) {
          continue;
        }

        // The user may have left, been deactivated or opted out since the
        // email was queued (contract 4.10).
        if (!(await this.recipientStillWelcome(row.userId, row.topic))) {
          await this.prisma.emailOutbox.update({
            where: { id: row.id },
            data: {
              status: 'FAILED',
              nextAttemptAt: clock(),
              lastError: SKIPPED_RECIPIENT_ERROR,
            },
          });
          result.skipped += 1;
          result.failed += 1;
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
          const stop = await this.recordFailure(
            row.id,
            row.attempts,
            error,
            clock(),
            result,
          );
          if (stop) {
            result.tokenFailure = true;
            break;
          }
          continue;
        }
        await this.prisma.emailOutbox.update({
          where: { id: row.id },
          data: { status: 'SENT', sentAt: clock(), lastError: null },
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

  /** The recipient exists, is active and still has the topic on. */
  private async recipientStillWelcome(
    userId: string | null,
    topic: EmailTopic,
  ): Promise<boolean> {
    if (userId === null) {
      return false;
    }
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        isActive: true,
        emailPreferences: {
          where: { topic },
          select: { enabled: true },
        },
      },
    });
    if (!user?.isActive) {
      return false;
    }
    return isTopicEnabled(topic, user.emailPreferences[0]?.enabled);
  }

  private async recordFailure(
    id: string,
    previousAttempts: number,
    error: unknown,
    now: Date,
    result: SenderResult,
  ): Promise<boolean> {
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
    return outcome.stopBatch;
  }
}
