import { Injectable } from '@nestjs/common';
import type { AttachmentKind, Prisma } from '../generated/prisma/client.js';

/** Each publishing feature supplies its own visibility predicate. */
@Injectable()
export class PublicFileAccessRegistry {
  private readonly scopes = new Map<
    AttachmentKind,
    Prisma.AttachmentWhereInput
  >();

  register(kind: AttachmentKind, scope: Prisma.AttachmentWhereInput) {
    if (this.scopes.has(kind))
      throw new Error(`A public file rule is already registered for ${kind}.`);
    this.scopes.set(kind, scope);
  }

  where(attachmentId: string): Prisma.AttachmentWhereInput {
    return {
      id: attachmentId,
      OR: [...this.scopes].map(([kind, scope]) => ({ kind, AND: [scope] })),
    };
  }
}
