import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import { AiJobRunner } from '../ai/ai-job-runner.js';
import { AiService } from '../ai/ai.service.js';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

export const POLICY_IMAGE_READING_JOB = 'policy-image-reading';

/** Nightly OCR for policy images; extracted passages are searchable by US12. */
@Injectable()
export class PolicyImageReaderService implements OnModuleInit {
  private readonly logger = new Logger(PolicyImageReaderService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly attachments: AttachmentsService,
    private readonly ai: AiService,
    private readonly runner: AiJobRunner,
    private readonly config: ConfigService,
    private readonly scheduler: SchedulerRegistry,
  ) {}

  onModuleInit(): void {
    const job = new CronJob(
      '0 30 2 * * *',
      () => void this.runNightly(),
      null,
      false,
      this.config.getOrThrow<string>('APP_TIMEZONE'),
    );
    this.scheduler.addCronJob(POLICY_IMAGE_READING_JOB, job);
    job.start();
  }

  async runNightly(): Promise<void> {
    await this.runner.run(POLICY_IMAGE_READING_JOB, (signal) =>
      this.readPending(signal),
    );
  }

  /** Public for operational recovery and deterministic testing. */
  async readPending(signal?: AbortSignal): Promise<void> {
    const images = await this.prisma.attachment.findMany({
      where: {
        kind: 'POLICY_IMAGE',
        policyId: { not: null },
        readStatus: { in: ['PENDING', 'FAILED'] },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: 50,
      select: { id: true },
    });

    for (const image of images) {
      if (signal?.aborted) return;
      await this.readOne(image.id);
    }
  }

  private async readOne(id: string): Promise<void> {
    try {
      const attachment = await this.attachments.getContent(id);
      if (!attachment || attachment.kind !== 'POLICY_IMAGE') return;
      const policy = await this.prisma.policyArticle.findFirst({
        where: {
          id:
            (
              await this.prisma.attachment.findUnique({
                where: { id },
                select: { policyId: true },
              })
            )?.policyId ?? '',
        },
        select: { id: true, title: true },
      });
      if (!policy) {
        await this.prisma.attachment.updateMany({
          where: { id, kind: 'POLICY_IMAGE' },
          data: {
            readStatus: 'SKIPPED',
            readAt: new Date(),
            extractedText: null,
          },
        });
        return;
      }

      const result = await this.ai.ocrText({
        bytes: attachment.data,
        fileName: attachment.fileName,
        mimeType: attachment.mimeType,
        feature: 'IMAGE_READ',
      });
      if (!result.ok) {
        await this.prisma.attachment.updateMany({
          where: { id, kind: 'POLICY_IMAGE' },
          data: {
            readStatus: result.reason === 'DISABLED' ? 'SKIPPED' : 'FAILED',
            readAt: new Date(),
            extractedText: null,
          },
        });
        await this.prisma.knowledgeChunk.deleteMany({
          where: { attachmentId: id, sourceType: 'POLICY_IMAGE' },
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
          where: { id },
          data: {
            readStatus: 'DONE',
            readAt: new Date(),
            extractedText: text,
          },
        });
        await tx.knowledgeChunk.deleteMany({
          where: { attachmentId: id, sourceType: 'POLICY_IMAGE' },
        });
        if (chunks.length) {
          await tx.knowledgeChunk.createMany({
            data: chunks.map((chunk, index) => ({
              sourceType: 'POLICY_IMAGE',
              policyId: policy.id,
              attachmentId: id,
              label: `${policy.title} image`,
              text: chunk,
              position: index + 1,
            })),
          });
        }
      });
    } catch (error) {
      const name = error instanceof Error ? error.name : typeof error;
      this.logger.warn(
        `Policy image reading failed: attachmentId=${id} error=${name}`,
      );
      try {
        await this.prisma.attachment.updateMany({
          where: { id, kind: 'POLICY_IMAGE' },
          data: { readStatus: 'FAILED', readAt: new Date() },
        });
      } catch {
        // A failed reader must not stop the rest of the nightly batch.
      }
    }
  }
}
