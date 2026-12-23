import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { apiError } from '../common/api-error.js';
import type { AttachmentKind, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  ATTACHMENT_STORED,
  type AttachmentStoredPayload,
} from './attachment-events.js';
import {
  FILE_REQUIRED_MESSAGE,
  FILE_TOO_LARGE_MESSAGE,
  INVALID_FILE_TYPE_MESSAGES,
  MAX_ATTACHMENT_BYTES,
  type AttachmentContent,
  type AttachmentMeta,
  type AttachmentRecord,
  type UploadedFile,
} from './attachment.types.js';
import { sanitiseFileName } from './file-name.js';
import { detectMimeType, isAllowedMimeType } from './file-signature.js';
import { createHash } from 'node:crypto';

export interface StoreAttachmentInput {
  file: UploadedFile | undefined | null;
  kind: AttachmentKind;
  uploader: Pick<AuthenticatedUser, 'id' | 'fullName'>;
  caption?: string | null;
  /**
   * The caller's Prisma transaction client. When given, the row is written in
   * that transaction and NO event is emitted: call `emitStored` after the
   * transaction commits.
   */
  tx?: Prisma.TransactionClient;
}

/** Every column except the bytes and the extracted text. */
const RECORD_SELECT = {
  id: true,
  kind: true,
  fileName: true,
  mimeType: true,
  sizeBytes: true,
  sha256: true,
  caption: true,
  uploadedBy: true,
  uploadedByName: true,
  readStatus: true,
  readAt: true,
  createdAt: true,
} satisfies Prisma.AttachmentSelect;

function toMeta(record: {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  readStatus: AttachmentMeta['readStatus'];
}): AttachmentMeta {
  return {
    id: record.id,
    fileName: record.fileName,
    mimeType: record.mimeType,
    sizeBytes: record.sizeBytes,
    readStatus: record.readStatus,
  };
}

@Injectable()
export class AttachmentsService {
  private readonly logger = new Logger(AttachmentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventEmitter2,
  ) {}

  /**
   * Validate and store one uploaded file (Sprint 3 contract 9.3). The stored
   * `mimeType` is the type detected from the bytes, never the browser's.
   *
   * Without `tx`, `ATTACHMENT_STORED` is emitted after the row is written.
   * With `tx`, nothing is emitted: the row may still roll back, so the caller
   * must call `emitStored(id)` after its transaction commits.
   */
  async store(input: StoreAttachmentInput): Promise<AttachmentMeta> {
    const { file, kind, uploader, tx } = input;

    if (!file || !file.buffer || file.buffer.length === 0) {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        'FILE_REQUIRED',
        FILE_REQUIRED_MESSAGE,
      );
    }
    if (file.buffer.length > MAX_ATTACHMENT_BYTES) {
      throw apiError(
        HttpStatus.PAYLOAD_TOO_LARGE,
        'FILE_TOO_LARGE',
        FILE_TOO_LARGE_MESSAGE,
      );
    }

    const mimeType = detectMimeType(file.buffer);
    if (!isAllowedMimeType(kind, mimeType)) {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        'INVALID_FILE_TYPE',
        INVALID_FILE_TYPE_MESSAGES[kind],
      );
    }

    const created = await (tx ?? this.prisma).attachment.create({
      data: {
        kind,
        fileName: sanitiseFileName(file.originalname),
        mimeType,
        sizeBytes: file.buffer.length,
        sha256: createHash('sha256').update(file.buffer).digest('hex'),
        data: file.buffer,
        caption: input.caption ?? null,
        uploadedBy: uploader.id,
        uploadedByName: uploader.fullName,
        readStatus: 'PENDING',
      },
      select: RECORD_SELECT,
    });

    if (!tx) {
      this.emitStoredEvent(created);
    }
    return toMeta(created);
  }

  /**
   * Emit `ATTACHMENT_STORED` for an attachment stored with a caller-owned
   * transaction. Call it after that transaction commits. Does nothing when
   * the attachment does not exist.
   */
  async emitStored(attachmentId: string): Promise<void> {
    const record = await this.findMeta(attachmentId);
    if (record) {
      this.emitStoredEvent(record);
    }
  }

  /** The attachment without its bytes. */
  async findMeta(id: string): Promise<AttachmentRecord | null> {
    return this.prisma.attachment.findUnique({
      where: { id },
      select: RECORD_SELECT,
    });
  }

  /** The attachment with its bytes, for downloads and readers. */
  async getContent(id: string): Promise<AttachmentContent | null> {
    const row = await this.prisma.attachment.findUnique({
      where: { id },
      select: { ...RECORD_SELECT, data: true },
    });
    if (!row) {
      return null;
    }
    return { ...row, data: Buffer.from(row.data) };
  }

  /** Delete one attachment. Returns false when it does not exist. */
  async delete(id: string, tx?: Prisma.TransactionClient): Promise<boolean> {
    const result = await (tx ?? this.prisma).attachment.deleteMany({
      where: { id },
    });
    return result.count > 0;
  }

  private emitStoredEvent(record: {
    id: string;
    kind: AttachmentKind;
    sha256: string;
  }): void {
    const payload: AttachmentStoredPayload = {
      attachmentId: record.id,
      kind: record.kind,
      sha256: record.sha256,
    };
    // Deferred so a listener can never fail the upload, and so reading starts
    // after the response is sent.
    setImmediate(() => {
      try {
        this.events.emit(ATTACHMENT_STORED, payload);
      } catch (error) {
        this.logger.error(
          `A ${ATTACHMENT_STORED} listener failed: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    });
  }
}
