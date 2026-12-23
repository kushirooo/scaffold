import { Injectable } from '@nestjs/common';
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
   * notification per crossing, even when two runs start together: the level
   * change is a conditional update (`WHERE level = <stored>`), and only the
   * run whose update changed a row sends the notification.
   */
  async evaluate(projectId: string): Promise<BudgetAlertResult> {
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, isArchived: false },
      select: { name: true, ownerId: true },
    });
    if (!project) {
      return 'skipped';
    }

    const figures = await this.summaries.figures(projectId);

    // `INSERT … ON CONFLICT DO NOTHING`: a missing row means NONE.
    await this.prisma.budgetAlertState.createMany({
      data: [{ projectId, level: 'NONE' }],
      skipDuplicates: true,
    });
    const state = await this.prisma.budgetAlertState.findUniqueOrThrow({
      where: { projectId },
      select: { level: true },
    });

    const transition = alertTransition(state.level, figures.alertLevel);
    if (transition === 'unchanged') {
      return 'unchanged';
    }

    return this.prisma.$transaction(async (tx) => {
      const moved = await tx.budgetAlertState.updateMany({
        where: { projectId, level: state.level },
        data: { level: figures.alertLevel },
      });
      if (moved.count !== 1) {
        return 'unchanged';
      }
      if (transition === 'lowered') {
        return 'lowered';
      }
      // Raised means the new level is above the stored one, so not `NONE`.
      const level = figures.alertLevel;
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
