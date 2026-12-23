import { Injectable } from '@nestjs/common';
import type { BudgetAlertLevel } from './budget.rules.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  alertTransition,
  budgetAlertMessage,
  BUDGET_ALERT_TITLE,
} from './budget-alert.rules.js';
import { BudgetSummaryService } from './budget-summary.service.js';

/**
 * - `raised`: the level went up; one notification was sent.
 * - `lowered`: the level went down; stored, nothing sent.
 * - `unchanged`: same level, or another run moved it first.
 * - `skipped`: the project is missing or archived.
 */
export type BudgetAlertResult = 'raised' | 'lowered' | 'unchanged' | 'skipped';

/** Budget alerts (Sprint 3 contract 4.3). */
@Injectable()
export class BudgetAlertService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly summaries: BudgetSummaryService,
  ) {}

  /**
   * Compare the project's alert level with the stored one. Exactly one
   * notification per crossing, even when runs start together.
   *
   * One short transaction per project: the state row is locked first, and
   * only then are the figures read. A run that waits for the lock therefore
   * sums the expenses after the run before it has committed, so a stale sum
   * can never lower a level that a newer run raised. The lock covers one
   * project and ends with the transaction, never the whole job.
   */
  async evaluate(projectId: string): Promise<BudgetAlertResult> {
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, isArchived: false },
      select: { name: true, ownerId: true, budget: true },
    });
    if (!project) {
      return 'skipped';
    }

    // `INSERT … ON CONFLICT DO NOTHING`: a missing row means NONE.
    await this.prisma.budgetAlertState.createMany({
      data: [{ projectId, level: 'NONE' }],
      skipDuplicates: true,
    });

    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ level: BudgetAlertLevel }>>`
        SELECT level::text AS level
        FROM budget_alert_states
        WHERE project_id = ${projectId}::uuid
        FOR UPDATE
      `;
      const stored = rows[0]?.level;
      if (!stored) {
        // The project was deleted after the check above.
        return 'skipped';
      }

      const figures = await this.summaries.figures(projectId, tx, project);
      const level = figures.alertLevel;
      const transition = alertTransition(stored, level);
      if (transition === 'unchanged') {
        return 'unchanged';
      }

      await tx.budgetAlertState.update({
        where: { projectId },
        data: { level },
      });
      if (transition === 'lowered') {
        return 'lowered';
      }
      // Raised means the new level is above the stored one, so not `NONE`.
      if (level === 'NONE') {
        return 'unchanged';
      }
      await tx.notification.create({
        data: {
          userId: project.ownerId,
          projectId,
          type: 'BUDGET_ALERT',
          title: BUDGET_ALERT_TITLE,
          message: budgetAlertMessage(level, {
            projectName: project.name,
            remaining: figures.remaining,
            budget: figures.total,
          }),
        },
      });
      return 'raised';
    });
  }
}
