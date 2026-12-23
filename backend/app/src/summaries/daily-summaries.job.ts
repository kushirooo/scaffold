import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import { AiJobRunner } from '../ai/ai-job-runner.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SummariesService } from './summaries.service.js';

export const DAILY_SUMMARIES_JOB = 'daily-project-summaries';
export const EVENT_SUMMARIES_JOB = 'event-project-summaries';

@Injectable()
export class DailySummariesJob implements OnModuleInit {
  private readonly logger = new Logger(DailySummariesJob.name);

  constructor(
    private readonly runner: AiJobRunner,
    private readonly prisma: PrismaService,
    private readonly summaries: SummariesService,
    private readonly config: ConfigService,
    private readonly scheduler: SchedulerRegistry,
  ) {}

  onModuleInit(): void {
    const job = new CronJob(
      '0 0 7 * * *',
      () => void this.tick(),
      null,
      false,
      this.config.getOrThrow<string>('APP_TIMEZONE'),
    );
    this.scheduler.addCronJob(DAILY_SUMMARIES_JOB, job);
    job.start();
    // Offset the half-hourly scan from the 07:00 daily run.
    const events = new CronJob(
      '0 5,35 * * * *',
      () => void this.tickEvents(),
      null,
      false,
      this.config.getOrThrow<string>('APP_TIMEZONE'),
    );
    this.scheduler.addCronJob(EVENT_SUMMARIES_JOB, events);
    events.start();
  }

  async tickEvents(): Promise<void> {
    await this.runner.run(EVENT_SUMMARIES_JOB, (signal) =>
      this.generateAll(signal, 'EVENT'),
    );
  }

  async tick(): Promise<void> {
    await this.runner.run(DAILY_SUMMARIES_JOB, (signal) =>
      this.generateAll(signal),
    );
  }

  async generateAll(
    signal?: AbortSignal,
    trigger: 'DAILY' | 'EVENT' = 'DAILY',
  ): Promise<void> {
    const projects = await this.prisma.project.findMany({
      where: {
        isArchived: false,
        ...(trigger === 'DAILY' ? { status: 'ACTIVE' as const } : {}),
      },
      orderBy: { id: 'asc' },
      select: { id: true },
    });
    for (const project of projects) {
      if (signal?.aborted) return;
      try {
        if (trigger === 'EVENT') await this.summaries.generateEvent(project.id);
        else await this.summaries.generateDaily(project.id);
      } catch (error) {
        this.logger.warn({
          event:
            trigger === 'DAILY'
              ? 'daily_summary_failed'
              : 'event_summary_failed',
          projectId: project.id,
          error: error instanceof Error ? error.name : 'unknown',
        });
      }
    }
  }
}
