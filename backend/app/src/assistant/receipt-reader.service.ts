import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { AiService } from '../ai/ai.service.js';
import { AttachmentsService } from '../attachments/attachments.service.js';
import {
  ATTACHMENT_STORED,
  type AttachmentStoredPayload,
} from '../attachments/attachment-events.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Reads project receipts into private, project-scoped assistant passages. */
@Injectable()
export class ReceiptReaderService {
  private readonly logger = new Logger(ReceiptReaderService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly attachments: AttachmentsService,
    private readonly ai: AiService,
  ) {}

  @OnEvent(ATTACHMENT_STORED, { async: true })
  async onAttachmentStored(event: AttachmentStoredPayload): Promise<void> {
    if (event.kind !== 'RECEIPT') return;
    try {
      const attachment = await this.attachments.getContent(event.attachmentId);
      if (!attachment || attachment.kind !== 'RECEIPT') return;
      const expense = await this.prisma.expense.findFirst({
        where: { receiptId: attachment.id, deletedAt: null },
        select: {
          id: true,
          projectId: true,
          project: { select: { isArchived: true, name: true } },
        },
      });

      // General expenses and archived projects are not assistant knowledge.
      if (
        !expense?.projectId ||
        !expense.project ||
        expense.project.isArchived
      ) {
        await this.prisma.attachment.updateMany({
          where: { id: attachment.id, kind: 'RECEIPT' },
          data: {
            readStatus: 'SKIPPED',
            readAt: new Date(),
            extractedText: null,
          },
        });
        return;
      }
      const projectName = expense.project.name;

      const result = await this.ai.ocrText({
        bytes: attachment.data,
        fileName: attachment.fileName,
        mimeType: attachment.mimeType,
        feature: 'RECEIPT_OCR',
        projectId: expense.projectId,
      });
      if (!result.ok) {
        // The shared key is intentionally blank in local/e2e environments.
        // Preserve US08's PENDING upload state instead of classifying a
        // disabled OCR call as a completed or failed read.
        if (result.reason === 'DISABLED') return;
        await this.prisma.attachment.updateMany({
          where: { id: attachment.id, kind: 'RECEIPT' },
          data: {
            readStatus: 'FAILED',
            readAt: new Date(),
            extractedText: null,
          },
        });
        await this.prisma.knowledgeChunk.deleteMany({
          where: { attachmentId: attachment.id, sourceType: 'RECEIPT' },
        });
        return;
      }

      const text = result.text.trim().slice(0, 12_000);
      const chunks: string[] = [];
      for (let offset = 0; offset < text.length; offset += 1_000) {
        const chunk = text.slice(offset, offset + 1_000).trim();
        if (chunk) chunks.push(chunk);
      }
      await this.prisma.$transaction(async (tx) => {
        await tx.attachment.update({
          where: { id: attachment.id },
          data: {
            readStatus: 'DONE',
            readAt: new Date(),
            extractedText: text,
          },
        });
        await tx.knowledgeChunk.deleteMany({
          where: { attachmentId: attachment.id, sourceType: 'RECEIPT' },
        });
        if (chunks.length) {
          await tx.knowledgeChunk.createMany({
            data: chunks.map((chunk, index) => ({
              sourceType: 'RECEIPT',
              attachmentId: attachment.id,
              projectId: expense.projectId,
              label: `Receipt for ${projectName}`,
              text: chunk,
              position: index + 1,
            })),
          });
        }
      });
    } catch (error) {
      const name = error instanceof Error ? error.name : typeof error;
      this.logger.warn(
        `Receipt reading failed: attachmentId=${event.attachmentId} error=${name}`,
      );
      try {
        await this.prisma.attachment.updateMany({
          where: { id: event.attachmentId, kind: 'RECEIPT' },
          data: { readStatus: 'FAILED', readAt: new Date() },
        });
      } catch {
        // Event listeners must not fail the upload request.
      }
    }
  }
}
