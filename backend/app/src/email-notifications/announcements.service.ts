import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { apiError } from '../common/api-error.js';
import { startOfDayInTimeZone } from '../common/date.js';
import { renderAnnouncementEmail } from '../email/templates/notification.template.js';
import type { EmailStatus, UserRole } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateAnnouncementDto } from './dto/create-announcement.dto.js';
import {
  ANNOUNCEMENT_HISTORY_LIMIT,
  EMAIL_MESSAGES,
  MAX_ANNOUNCEMENTS_PER_DAY,
} from './email-notifications.messages.js';
import { EmailLinksService } from './email-links.service.js';
import { isTopicEnabled, topicDefinition } from './email-topics.js';

const ALL_ROLES: readonly UserRole[] = [
  'ADMIN',
  'PROJECT_MANAGER',
  'WORKER',
  'VIEWER',
];

/** Fixed key of the advisory lock that serialises the daily limit. */
const ANNOUNCEMENT_LOCK = 'mars-us21-announcements';

/** Contract 16.12. */
export interface AnnouncementResponse {
  id: string;
  subject: string;
  body: string;
  roles: UserRole[];
  sentByName: string;
  recipientCount: number;
  createdAt: string;
  delivery: { queued: number; sent: number; failed: number };
}

export interface AnnouncementMutation {
  message: string;
  data: AnnouncementResponse;
}

function forbidden(): never {
  throw apiError(
    HttpStatus.FORBIDDEN,
    'FORBIDDEN_ROLE',
    'You do not have permission to do this.',
  );
}

function invalidRole(): never {
  throw apiError(
    HttpStatus.BAD_REQUEST,
    'INVALID_ROLE',
    EMAIL_MESSAGES.invalidRole,
  );
}

/** Missing means all four roles; otherwise a non-empty list without repeats. */
export function parseAnnouncementRoles(value: unknown): UserRole[] {
  if (value === undefined) {
    return [...ALL_ROLES];
  }
  if (!Array.isArray(value) || value.length === 0) {
    return invalidRole();
  }
  const roles: UserRole[] = [];
  for (const item of value as unknown[]) {
    const role = ALL_ROLES.find((candidate) => candidate === item);
    if (role === undefined || roles.includes(role)) {
      return invalidRole();
    }
    roles.push(role);
  }
  return roles;
}

@Injectable()
export class AnnouncementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly links: EmailLinksService,
  ) {}

  /** Contract 14.5. Admin only. */
  async create(
    user: AuthenticatedUser,
    input: CreateAnnouncementDto,
    now: Date = new Date(),
  ): Promise<AnnouncementMutation> {
    if (user.role !== 'ADMIN') {
      forbidden();
    }
    const roles = parseAnnouncementRoles(input.roles);
    const dayStart = startOfDayInTimeZone(
      this.config.getOrThrow<string>('APP_TIMEZONE'),
      now,
    );

    const created = await this.prisma.$transaction(async (tx) => {
      // The lock lasts until this transaction ends, so two requests cannot
      // both count 4 and both insert the 5th and 6th announcement.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${ANNOUNCEMENT_LOCK}))`;

      const sentToday = await tx.announcement.count({
        where: { createdAt: { gte: dayStart } },
      });
      if (sentToday >= MAX_ANNOUNCEMENTS_PER_DAY) {
        throw apiError(
          HttpStatus.TOO_MANY_REQUESTS,
          'ANNOUNCEMENT_LIMIT',
          EMAIL_MESSAGES.announcementLimit,
        );
      }

      const candidates = await tx.user.findMany({
        where: { isActive: true, role: { in: roles } },
        select: { id: true, email: true },
        orderBy: { id: 'asc' },
      });
      const switches = await tx.emailPreference.findMany({
        where: {
          topic: 'ANNOUNCEMENT',
          userId: { in: candidates.map((candidate) => candidate.id) },
        },
        select: { userId: true, enabled: true },
      });
      const saved = new Map(switches.map((row) => [row.userId, row.enabled]));
      const recipients = candidates.filter((candidate) =>
        isTopicEnabled('ANNOUNCEMENT', saved.get(candidate.id)),
      );
      if (recipients.length === 0) {
        throw apiError(
          HttpStatus.BAD_REQUEST,
          'NO_RECIPIENTS',
          EMAIL_MESSAGES.noRecipients,
        );
      }

      const announcement = await tx.announcement.create({
        data: {
          subject: input.subject,
          body: input.body,
          roles,
          sentBy: user.id,
          sentByName: user.fullName,
          recipientCount: recipients.length,
        },
      });
      const label = topicDefinition('ANNOUNCEMENT').label;
      await tx.emailOutbox.createMany({
        data: recipients.map((recipient) => {
          const rendered = renderAnnouncementEmail({
            subject: input.subject,
            body: input.body,
            topicLabel: label,
            unsubscribeUrl: this.links.unsubscribeUrl(
              recipient.id,
              'ANNOUNCEMENT',
            ),
            settingsUrl: this.links.settingsUrl,
            logoUrl: this.links.logoUrl,
            fromAddress: this.links.fromAddress,
          });
          return {
            userId: recipient.id,
            toEmail: recipient.email,
            topic: 'ANNOUNCEMENT' as const,
            announcementId: announcement.id,
            subject: rendered.subject,
            textBody: rendered.text,
            htmlBody: rendered.html,
          };
        }),
      });
      return announcement;
    });

    return {
      message: EMAIL_MESSAGES.announcementQueued(created.recipientCount),
      data: this.toResponse(created, {
        queued: created.recipientCount,
        sent: 0,
        failed: 0,
      }),
    };
  }

  /** Contract 14.6: the newest 50, with live delivery counts. */
  async list(user: AuthenticatedUser): Promise<AnnouncementResponse[]> {
    if (user.role !== 'ADMIN') {
      forbidden();
    }
    const rows = await this.prisma.announcement.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: ANNOUNCEMENT_HISTORY_LIMIT,
    });
    const counts = await this.deliveryCounts(rows.map((row) => row.id));
    return rows.map((row) =>
      this.toResponse(
        row,
        counts.get(row.id) ?? { queued: 0, sent: 0, failed: 0 },
      ),
    );
  }

  /** One grouped query for every announcement of the page. */
  private async deliveryCounts(
    ids: readonly string[],
  ): Promise<Map<string, AnnouncementResponse['delivery']>> {
    const counts = new Map<string, AnnouncementResponse['delivery']>();
    if (ids.length === 0) {
      return counts;
    }
    const grouped = await this.prisma.emailOutbox.groupBy({
      by: ['announcementId', 'status'],
      where: { announcementId: { in: [...ids] } },
      _count: { _all: true },
    });
    const field: Record<EmailStatus, 'queued' | 'sent' | 'failed'> = {
      QUEUED: 'queued',
      SENT: 'sent',
      FAILED: 'failed',
    };
    for (const row of grouped) {
      if (row.announcementId === null) {
        continue;
      }
      const current = counts.get(row.announcementId) ?? {
        queued: 0,
        sent: 0,
        failed: 0,
      };
      current[field[row.status]] += row._count._all;
      counts.set(row.announcementId, current);
    }
    return counts;
  }

  private toResponse(
    row: {
      id: string;
      subject: string;
      body: string;
      roles: UserRole[];
      sentByName: string;
      recipientCount: number;
      createdAt: Date;
    },
    delivery: AnnouncementResponse['delivery'],
  ): AnnouncementResponse {
    return {
      id: row.id,
      subject: row.subject,
      body: row.body,
      roles: row.roles,
      sentByName: row.sentByName,
      recipientCount: row.recipientCount,
      createdAt: row.createdAt.toISOString(),
      delivery,
    };
  }
}
