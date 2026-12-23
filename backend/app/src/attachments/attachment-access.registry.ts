import { Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import type { AttachmentKind } from '../generated/prisma/client.js';
import type { AttachmentRecord } from './attachment.types.js';

export type AttachmentAccessCheck = (
  user: AuthenticatedUser,
  attachment: AttachmentRecord,
) => Promise<boolean>;

/**
 * One download access check per `AttachmentKind` (Sprint 3 contract 3.4).
 * The feature that owns a kind registers its check when its module starts:
 * US08 registers `RECEIPT`, US12 registers `POLICY_IMAGE`. A kind with no
 * check cannot be downloaded.
 */
@Injectable()
export class AttachmentAccessRegistry {
  private readonly checks = new Map<AttachmentKind, AttachmentAccessCheck>();

  register(kind: AttachmentKind, check: AttachmentAccessCheck): void {
    if (this.checks.has(kind)) {
      throw new Error(`An access check is already registered for ${kind}.`);
    }
    this.checks.set(kind, check);
  }

  async canAccess(
    user: AuthenticatedUser,
    attachment: AttachmentRecord,
  ): Promise<boolean> {
    const check = this.checks.get(attachment.kind);
    if (!check) {
      return false;
    }
    return check(user, attachment);
  }
}
