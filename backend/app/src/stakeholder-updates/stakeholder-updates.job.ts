import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { AiJobRunner } from '../ai/ai-job-runner.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ProgressPublisherService } from './progress-publisher.service.js';

export const STAKEHOLDER_UPDATES_JOB = 'stakeholder-updates';

/**
 * Every 5 minutes, evaluate every approved share of a live project
 * (contract 4.3, 4.12). `AiJobRunner` takes the lease and skips the run when
 * `AI_JOBS_ENABLED` is false.
 */
@Injectable()
export class StakeholderUpdatesJob {
  private readonly logger = new Logger(StakeholderUpdatesJob.name);

  constructor(
    private readonly runner: AiJobRunner,
    private readonly prisma: PrismaService,
    private readonly publisher: ProgressPublisherService,
  ) {}

  @Cron(CronExpression.EVERY_5_MINUTES, { name: STAKEHOLDER_UPDATES_JOB })
  async tick(): Promise<void> {
    await this.runner.run(STAKEHOLDER_UPDATES_JOB, (signal) =>
      this.evaluateAll(signal),
    );
  }

  /** Stops when `signal` fires. One failing milestone never stops the rest. */
  async evaluateAll(signal?: AbortSignal): Promise<void> {
    const shares = await this.prisma.milestoneShare.findMany({
      where: { status: 'APPROVED', project: { isArchived: false } },
      select: { milestoneId: true },
      orderBy: { milestoneId: 'asc' },
    });
    for (const share of shares) {
      if (signal?.aborted) {
        return;
      }
      try {
        await this.publisher.evaluate(share.milestoneId);
      } catch (error) {
        this.logger.error({
          event: 'stakeholder_update_failed',
          milestoneId: share.milestoneId,
          error: error instanceof Error ? error.name : typeof error,
        });
      }
    }
  }
}
