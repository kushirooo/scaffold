import { Injectable, Logger } from '@nestjs/common';
import {
  renderNotificationEmail,
  fallbackLink,
} from '../email/templates/notification.template.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BRIDGE_BATCH, BRIDGE_WINDOW_MS } from './email-delivery-rules.js';
import { EmailLinksService } from './email-links.service.js';
import {
  TOPIC_OF_NOTIFICATION_TYPE,
  isTopicEnabled,
  topicDefinition,
} from './email-topics.js';

export interface BridgeOptions {
  /** Defaults to the current time. */
  now?: Date;
  /** Only notifications of these projects. Tests use it to stay in scope. */
  projectIds?: readonly string[];
}

export interface BridgeResult {
  /** Emails put in the outbox. */
  queued: number;
  /** Handled without an email: inactive user or topic off. */
  skipped: number;
  /** Older than 24 hours and never handled: marked, no email. */
  expired: number;
  /** Items that failed and stay for the next run. */
  failed: number;
}

/**
 * First half of the `notification-emails` job (contract 4.10): turns new
 * notifications into outbox rows. `emailProcessedAt` is set in the same
 * transaction as the outbox insert, and only by the run that wins the
 * conditional update, so a notification is never queued twice.
 */
@Injectable()
export class EmailBridgeService {
  private readonly logger = new Logger(EmailBridgeService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly links: EmailLinksService,
  ) {}

  async run(
    signal?: AbortSignal,
    options: BridgeOptions = {},
  ): Promise<BridgeResult> {
    const now = options.now ?? new Date();
    const result: BridgeResult = {
      queued: 0,
      skipped: 0,
      expired: 0,
      failed: 0,
    };
    const scope =
      options.projectIds === undefined
        ? {}
        : { projectId: { in: [...options.projectIds] } };
    const cutoff = new Date(now.getTime() - BRIDGE_WINDOW_MS);

    // Too old to be useful: marked handled, never emailed.
    const expired = await this.prisma.notification.updateMany({
      where: { ...scope, emailProcessedAt: null, createdAt: { lt: cutoff } },
      data: { emailProcessedAt: now },
    });
    result.expired = expired.count;

    const notifications = await this.prisma.notification.findMany({
      where: { ...scope, emailProcessedAt: null, createdAt: { gte: cutoff } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: BRIDGE_BATCH,
      select: {
        id: true,
        type: true,
        title: true,
        message: true,
        link: true,
        projectId: true,
        project: { select: { name: true } },
        user: { select: { id: true, email: true, isActive: true } },
      },
    });
    if (notifications.length === 0) {
      return result;
    }

    // One query for every saved switch of the batch.
    const saved = await this.prisma.emailPreference.findMany({
      where: {
        userId: { in: [...new Set(notifications.map((n) => n.user.id))] },
      },
      select: { userId: true, topic: true, enabled: true },
    });
    const switches = new Map(
      saved.map((row) => [`${row.userId}:${row.topic}`, row.enabled]),
    );

    for (const notification of notifications) {
      if (signal?.aborted) {
        break;
      }
      try {
        const topic = TOPIC_OF_NOTIFICATION_TYPE[notification.type];
        const send =
          notification.user.isActive &&
          isTopicEnabled(
            topic,
            switches.get(`${notification.user.id}:${topic}`),
          );

        const rendered = send
          ? renderNotificationEmail({
              type: notification.type,
              title: notification.title,
              projectName: notification.project.name,
              message: notification.message,
              topicLabel: topicDefinition(topic).label,
              buttonUrl: this.links.absolute(
                notification.link ??
                  fallbackLink(notification.type, notification.projectId),
              ),
              unsubscribeUrl: this.links.unsubscribeUrl(
                notification.user.id,
                topic,
              ),
              settingsUrl: this.links.settingsUrl,
              logoUrl: this.links.logoUrl,
              fromAddress: this.links.fromAddress,
            })
          : null;

        const outcome = await this.prisma.$transaction(async (tx) => {
          const claimed = await tx.notification.updateMany({
            where: { id: notification.id, emailProcessedAt: null },
            data: { emailProcessedAt: now },
          });
          if (claimed.count === 0) {
            return 'taken' as const;
          }
          if (rendered === null) {
            return 'skipped' as const;
          }
          await tx.emailOutbox.create({
            data: {
              userId: notification.user.id,
              toEmail: notification.user.email,
              topic,
              notificationId: notification.id,
              subject: rendered.subject,
              textBody: rendered.text,
              htmlBody: rendered.html,
            },
          });
          return 'queued' as const;
        });

        if (outcome === 'queued') result.queued += 1;
        else if (outcome === 'skipped') result.skipped += 1;
      } catch (error) {
        // One bad notification never blocks the batch. Ids and error name only.
        result.failed += 1;
        this.logger.error({
          event: 'email_bridge_failed',
          notificationId: notification.id,
          error: error instanceof Error ? error.name : typeof error,
        });
      }
    }
    return result;
  }
}
