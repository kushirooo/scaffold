import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import { AiJobRunner } from '../ai/ai-job-runner.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SummariesService } from './summaries.service.js';

export const DAILY_SUMMARIES_JOB = 'daily-project-summaries';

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
  }

  async tick(): Promise<void> {
    await this.runner.run(DAILY_SUMMARIES_JOB, (signal) =>
      this.generateAll(signal),
    );
  }

  async generateAll(signal?: AbortSignal): Promise<void> {
    const projects = await this.prisma.project.findMany({
      where: { isArchived: false },
      orderBy: { id: 'asc' },
      select: { id: true },
    });
    for (const project of projects) {
      if (signal?.aborted) return;
      try {
        await this.summaries.generateDaily(project.id);
      } catch (error) {
        this.logger.warn({
          event: 'daily_summary_failed',
          projectId: project.id,
          error: error instanceof Error ? error.name : 'unknown',
        });
      }
    }
  }
}
