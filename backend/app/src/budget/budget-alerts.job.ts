import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { AiJobRunner } from '../ai/ai-job-runner.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BudgetAlertService } from './budget-alert.service.js';

export const BUDGET_ALERTS_JOB = 'budget-alerts';

/**
 * Every 30 minutes, check every non-archived project (contract 4.3, 4.11).
 * This catches budget edits made through `PATCH /projects/:id`.
 * `AiJobRunner` takes the lease and skips the run when `AI_JOBS_ENABLED` is
 * false.
 */
@Injectable()
export class BudgetAlertsJob {
  private readonly logger = new Logger(BudgetAlertsJob.name);

  constructor(
    private readonly runner: AiJobRunner,
    private readonly prisma: PrismaService,
    private readonly alerts: BudgetAlertService,
  ) {}

  @Cron(CronExpression.EVERY_30_MINUTES, { name: BUDGET_ALERTS_JOB })
  async tick(): Promise<void> {
    await this.runner.run(BUDGET_ALERTS_JOB, (signal) => this.checkAll(signal));
  }

  /** Stops when `signal` fires. One failing project never stops the rest. */
  async checkAll(signal?: AbortSignal): Promise<void> {
    const projects = await this.prisma.project.findMany({
      where: { isArchived: false },
      select: { id: true },
      orderBy: { id: 'asc' },
    });
    for (const project of projects) {
      if (signal?.aborted) {
        return;
      }
      try {
        await this.alerts.evaluate(project.id);
      } catch (error) {
        this.logger.error({
          event: 'budget_alert_failed',
          projectId: project.id,
          error: error instanceof Error ? error.name : typeof error,
        });
      }
    }
  }
}
