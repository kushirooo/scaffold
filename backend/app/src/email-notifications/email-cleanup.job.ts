import { Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import { AiJobRunner } from '../ai/ai-job-runner.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  FAILED_RETENTION_DAYS,
  KEY_RETENTION_DAYS,
  SENT_RETENTION_DAYS,
} from './email-delivery-rules.js';

export const EMAIL_CLEANUP_JOB = 'email-cleanup';

export interface CleanupResult {
  sent: number;
  failed: number;
  keys: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** 03:00 `APP_TIMEZONE` (contract 4.10, 4.12). */
@Injectable()
export class EmailCleanupJob implements OnModuleInit {
  constructor(
    private readonly runner: AiJobRunner,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly scheduler: SchedulerRegistry,
  ) {}

  onModuleInit(): void {
    const job = new CronJob(
      '0 0 3 * * *',
      () => void this.tick(),
      null,
      false,
      this.config.getOrThrow<string>('APP_TIMEZONE'),
    );
    this.scheduler.addCronJob(EMAIL_CLEANUP_JOB, job);
    job.start();
  }

  async tick(): Promise<void> {
    await this.runner.run(EMAIL_CLEANUP_JOB, async (signal) => {
      await this.cleanup(signal);
    });
  }

  /**
   * Deletes `SENT` rows older than 30 days, `FAILED` rows older than 90 days
   * and `notification_keys` older than 90 days. Stops when `signal` fires.
   */
  async cleanup(
    signal?: AbortSignal,
    now: Date = new Date(),
  ): Promise<CleanupResult> {
    const before = (days: number): Date =>
      new Date(now.getTime() - days * DAY_MS);
    const result: CleanupResult = { sent: 0, failed: 0, keys: 0 };

    if (signal?.aborted) return result;
    result.sent = (
      await this.prisma.emailOutbox.deleteMany({
        where: { status: 'SENT', sentAt: { lt: before(SENT_RETENTION_DAYS) } },
      })
    ).count;
    if (signal?.aborted) return result;
    result.failed = (
      await this.prisma.emailOutbox.deleteMany({
        where: {
          status: 'FAILED',
          createdAt: { lt: before(FAILED_RETENTION_DAYS) },
        },
      })
    ).count;
    if (signal?.aborted) return result;
    result.keys = (
      await this.prisma.notificationKey.deleteMany({
        where: { createdAt: { lt: before(KEY_RETENTION_DAYS) } },
      })
    ).count;
    return result;
  }
}
