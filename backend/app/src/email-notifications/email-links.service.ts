import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { logoUrlFor } from '../email/templates/render.js';
import type { EmailTopic } from '../generated/prisma/client.js';
import {
  signUnsubscribeToken,
  verifyUnsubscribeToken,
  type UnsubscribeTokenPayload,
} from './unsubscribe-token.js';

/** The links and addresses every notification email needs (contract 17.4). */
@Injectable()
export class EmailLinksService {
  private readonly frontendUrl: string;
  private readonly secret: string;
  readonly fromAddress: string;

  constructor(config: ConfigService) {
    this.frontendUrl = config.getOrThrow<string>('FRONTEND_URL');
    this.secret = config.getOrThrow<string>('JWT_SECRET');
    this.fromAddress = config.getOrThrow<string>('MAIL_FROM');
  }

  get logoUrl(): string {
    return logoUrlFor(this.frontendUrl);
  }

  get settingsUrl(): string {
    return `${this.frontendUrl}/settings/notifications`;
  }

  /** An app path (`/projects/...`) as an absolute URL. */
  absolute(path: string): string {
    return `${this.frontendUrl}${path}`;
  }

  unsubscribeUrl(userId: string, topic: EmailTopic): string {
    const token = signUnsubscribeToken(this.secret, userId, topic);
    return `${this.frontendUrl}/unsubscribe?token=${token}`;
  }

  verifyToken(token: unknown): UnsubscribeTokenPayload | null {
    return verifyUnsubscribeToken(this.secret, token);
  }
}
