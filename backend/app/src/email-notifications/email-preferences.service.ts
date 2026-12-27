import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { apiError } from '../common/api-error.js';
import type { EmailTopic } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { UpdateEmailPreferencesDto } from './dto/update-email-preferences.dto.js';
import { EMAIL_MESSAGES } from './email-notifications.messages.js';
import {
  EMAIL_TOPIC_DEFINITIONS,
  isTopicEnabled,
  topicsForRole,
} from './email-topics.js';

export interface EmailPreferenceItem {
  topic: EmailTopic;
  label: string;
  description: string;
  enabled: boolean;
  defaultEnabled: boolean;
}

/** Contract 16.11. */
export interface EmailPreferences {
  email: string;
  topics: EmailPreferenceItem[];
}

@Injectable()
export class EmailPreferencesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Contract 14.1: only the topics shown to the user's role, in 4.9 order. */
  async get(user: AuthenticatedUser): Promise<EmailPreferences> {
    const saved = await this.prisma.emailPreference.findMany({
      where: { userId: user.id },
      select: { topic: true, enabled: true },
    });
    const switches = new Map(saved.map((row) => [row.topic, row.enabled]));
    return {
      email: user.email,
      topics: topicsForRole(user.role).map((definition) => ({
        topic: definition.topic,
        label: definition.label,
        description: definition.description,
        enabled: isTopicEnabled(
          definition.topic,
          switches.get(definition.topic),
        ),
        defaultEnabled: definition.defaultEnabled,
      })),
    };
  }

  /**
   * Contract 14.2. Every field is checked before anything is written, so a
   * topic the role cannot see changes nothing.
   */
  async update(
    user: AuthenticatedUser,
    input: UpdateEmailPreferencesDto,
  ): Promise<EmailPreferences> {
    const sent = EMAIL_TOPIC_DEFINITIONS.flatMap((definition) => {
      const value = (input as Record<string, boolean | undefined>)[
        definition.field
      ];
      return value === undefined ? [] : [{ definition, enabled: value }];
    });
    if (sent.length === 0) {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_FAILED',
        EMAIL_MESSAGES.emptySettings,
      );
    }
    if (sent.some(({ definition }) => !definition.roles.includes(user.role))) {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        'TOPIC_NOT_AVAILABLE',
        EMAIL_MESSAGES.topicNotAvailable,
      );
    }

    await this.prisma.$transaction(
      sent.map(({ definition, enabled }) =>
        this.prisma.emailPreference.upsert({
          where: {
            userId_topic: { userId: user.id, topic: definition.topic },
          },
          create: { userId: user.id, topic: definition.topic, enabled },
          update: { enabled },
        }),
      ),
    );
    return this.get(user);
  }
}
