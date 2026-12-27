import { HttpStatus, Injectable } from '@nestjs/common';
import { apiError } from '../common/api-error.js';
import type { EmailTopic } from '../generated/prisma/client.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { EMAIL_MESSAGES } from './email-notifications.messages.js';
import { EmailLinksService } from './email-links.service.js';
import {
  ALL_EMAIL_TOPICS,
  isTopicEnabled,
  topicDefinition,
} from './email-topics.js';
import { maskEmail } from './unsubscribe-token.js';

export interface UnsubscribeCheck {
  topic: EmailTopic;
  label: string;
  enabled: boolean;
  /** Masked: `a***@gmail.com`. */
  email: string;
}

export interface UnsubscribeResult {
  message: string;
  data: { topic: EmailTopic; label: string; all: boolean };
}

function invalidLink(): never {
  throw apiError(
    HttpStatus.BAD_REQUEST,
    'INVALID_UNSUBSCRIBE_LINK',
    EMAIL_MESSAGES.invalidUnsubscribeLink,
  );
}

/** Contract 14.3, 14.4 and 4.11. */
@Injectable()
export class UnsubscribeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly links: EmailLinksService,
  ) {}

  /** The token, then the user. Every failure is the same 400. */
  private async resolve(
    token: unknown,
  ): Promise<{ userId: string; topic: EmailTopic; email: string }> {
    const payload = this.links.verifyToken(token);
    if (!payload) {
      invalidLink();
    }
    const user = await this.prisma.user.findUnique({
      where: { id: payload.userId },
      select: { id: true, email: true },
    });
    if (!user) {
      invalidLink();
    }
    return { userId: user.id, topic: payload.topic, email: user.email };
  }

  /** Changes nothing: a mail scanner opening the link unsubscribes nobody. */
  async check(token: unknown): Promise<UnsubscribeCheck> {
    const { userId, topic, email } = await this.resolve(token);
    const saved = await this.prisma.emailPreference.findUnique({
      where: { userId_topic: { userId, topic } },
      select: { enabled: true },
    });
    return {
      topic,
      label: topicDefinition(topic).label,
      enabled: isTopicEnabled(topic, saved?.enabled),
      email: maskEmail(email),
    };
  }

  /** Turns the topic off, or every topic with `all`. Twice is harmless. */
  async unsubscribe(token: unknown, all: boolean): Promise<UnsubscribeResult> {
    const { userId, topic } = await this.resolve(token);
    const topics = all ? ALL_EMAIL_TOPICS : [topic];
    try {
      await this.prisma.$transaction(
        topics.map((target) =>
          this.prisma.emailPreference.upsert({
            where: { userId_topic: { userId, topic: target } },
            create: { userId, topic: target, enabled: false },
            update: { enabled: false },
          }),
        ),
      );
    } catch (error) {
      // The user was deleted between the lookup and the write.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === 'P2003' || error.code === 'P2025')
      ) {
        invalidLink();
      }
      throw error;
    }
    const label = topicDefinition(topic).label;
    return {
      message: all
        ? EMAIL_MESSAGES.unsubscribeAll
        : EMAIL_MESSAGES.unsubscribeTopic(label),
      data: { topic, label, all },
    };
  }
}
