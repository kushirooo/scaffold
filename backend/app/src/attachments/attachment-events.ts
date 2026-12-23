import type { AttachmentKind } from '../generated/prisma/client.js';

/**
 * Emitted after an attachment is stored and committed, on the next tick, so
 * it never runs inside the request. US12 listens to it to read the file.
 * Listeners should use `@OnEvent(ATTACHMENT_STORED, { async: true })` and must
 * not throw.
 */
export const ATTACHMENT_STORED = 'attachment.stored' as const;

export interface AttachmentStoredPayload {
  attachmentId: string;
  kind: AttachmentKind;
  sha256: string;
}
