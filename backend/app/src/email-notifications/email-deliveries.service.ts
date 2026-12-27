import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { apiError } from '../common/api-error.js';
import type { EmailStatus, EmailTopic } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  DELIVERY_LIST_LIMIT,
  EMAIL_MESSAGES,
  type DeliveryStatusFilter,
} from './email-notifications.messages.js';

/** Contract 16.13. There is no body field. */
export interface EmailDeliveryResponse {
  id: string;
  toEmail: string;
  topic: EmailTopic;
  subject: string;
  status: EmailStatus;
  attempts: number;
  lastError: string | null;
  nextAttemptAt: string;
  sentAt: string | null;
  createdAt: string;
}

/** Only these columns are read: the bodies never leave the database. */
const DELIVERY_SELECT = {
  id: true,
  toEmail: true,
  topic: true,
  subject: true,
  status: true,
  attempts: true,
  lastError: true,
  nextAttemptAt: true,
  sentAt: true,
  createdAt: true,
} as const;

function forbidden(): never {
  throw apiError(
    HttpStatus.FORBIDDEN,
    'FORBIDDEN_ROLE',
    'You do not have permission to do this.',
  );
}

@Injectable()
export class EmailDeliveriesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Contract 14.7: the newest 200 rows with the status (default FAILED). */
  async list(
    user: AuthenticatedUser,
    status: DeliveryStatusFilter = 'FAILED',
  ): Promise<EmailDeliveryResponse[]> {
    if (user.role !== 'ADMIN') {
      forbidden();
    }
    const rows = await this.prisma.emailOutbox.findMany({
      where: { status },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: DELIVERY_LIST_LIMIT,
      select: DELIVERY_SELECT,
    });
    return rows.map((row) => this.toResponse(row));
  }

  /**
   * Contract 14.8. A single conditional update decides the result, so two
   * clicks queue the row once and the second gets 409.
   */
  async retry(
    user: AuthenticatedUser,
    id: string,
    now: Date = new Date(),
  ): Promise<{ message: string; data: EmailDeliveryResponse }> {
    if (user.role !== 'ADMIN') {
      forbidden();
    }
    const existing = await this.prisma.emailOutbox.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!existing) {
      throw apiError(
        HttpStatus.NOT_FOUND,
        'NOT_FOUND',
        'The item was not found.',
      );
    }
    const updated = await this.prisma.emailOutbox.updateMany({
      where: { id, status: 'FAILED' },
      data: {
        status: 'QUEUED',
        attempts: 0,
        nextAttemptAt: now,
        lastError: null,
      },
    });
    if (updated.count === 0) {
      throw apiError(
        HttpStatus.CONFLICT,
        'DELIVERY_NOT_FAILED',
        EMAIL_MESSAGES.deliveryNotFailed,
      );
    }
    const row = await this.prisma.emailOutbox.findUniqueOrThrow({
      where: { id },
      select: DELIVERY_SELECT,
    });
    return {
      message: EMAIL_MESSAGES.deliveryQueued,
      data: this.toResponse(row),
    };
  }

  private toResponse(row: {
    id: string;
    toEmail: string;
    topic: EmailTopic;
    subject: string;
    status: EmailStatus;
    attempts: number;
    lastError: string | null;
    nextAttemptAt: Date;
    sentAt: Date | null;
    createdAt: Date;
  }): EmailDeliveryResponse {
    return {
      id: row.id,
      toEmail: row.toEmail,
      topic: row.topic,
      subject: row.subject,
      status: row.status,
      attempts: row.attempts,
      lastError: row.lastError,
      nextAttemptAt: row.nextAttemptAt.toISOString(),
      sentAt: row.sentAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    };
  }
}
