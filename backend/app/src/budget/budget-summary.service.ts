import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { apiError } from '../common/api-error.js';
import { toDateOnly, todayInTimeZone } from '../common/date.js';
import {
  calendarMonth,
  milestoneHealth,
  projectHealth,
  taskHealth,
} from '../dashboard/dashboard.rules.js';
import type { HealthStatus } from '../dashboard/dashboard.types.js';
import {
  EXPENSE_CATEGORIES,
  type ExpenseCategoryValue,
} from '../expenses/expense.types.js';
import { Prisma } from '../generated/prisma/client.js';
import { isMilestoneComplete } from '../milestones/milestone.rules.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { isTaskOverdue } from '../tasks/task.rules.js';
import { toBudgetCsv } from './budget-summary.csv.js';
import type {
  BudgetExportExpense,
  BudgetSummary,
} from './budget-summary.types.js';
import {
  budgetFigures,
  toMoney,
  toPercent,
  type BudgetFigures,
} from './budget.rules.js';
import {
  completionPercent,
  daysRemaining,
  elapsedPercent,
  isPastEndDate,
  milestoneCounts,
  trailingMonths,
} from './progress.rules.js';

/** The `byMonth` chart shows this many months (contract 11.1). */
export const BUDGET_MONTHS = 6;

const ZERO = new Prisma.Decimal(0);

function notFound(): never {
  throw apiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'The item was not found.');
}

/**
 * Budget figures of one project (Sprint 3 contract 4.2, 4.4, 11.1).
 *
 * No access check lives here: the routes check the caller with
 * `ProjectAccessService`, and later cards (alerts, AI summaries, delay
 * analysis, the assistant) call this service for projects they have already
 * authorised.
 */
@Injectable()
export class BudgetSummaryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Approved, pending and the derived figures, as Decimals.
   *
   * It throws a 404 `HttpException` for a missing or archived project, because
   * the summary route shares it. A caller without a user (a listener, a job)
   * must load and check the project first, and pass it as `project` so the row
   * is not read twice.
   *
   * `db` is the Prisma client, or a transaction client when the caller needs
   * the sums to be read under its own lock (the budget alerts do).
   */
  async figures(
    projectId: string,
    db: PrismaService | Prisma.TransactionClient = this.prisma,
    project?: { budget: Prisma.Decimal },
  ): Promise<BudgetFigures> {
    const loaded =
      project ??
      (await db.project.findFirst({
        where: { id: projectId, isArchived: false },
        select: { budget: true },
      }));
    if (!loaded) {
      notFound();
    }
    const groups = await db.expense.groupBy({
      by: ['status'],
      where: {
        projectId,
        deletedAt: null,
        status: { in: ['APPROVED', 'PENDING'] },
      },
      _sum: { amount: true },
    });
    const sumFor = (status: 'APPROVED' | 'PENDING'): Prisma.Decimal =>
      groups.find((group) => group.status === status)?._sum.amount ?? ZERO;
    return budgetFigures({
      budget: loaded.budget,
      approved: sumFor('APPROVED'),
      pending: sumFor('PENDING'),
    });
  }

  /** The whole contract 11.1 payload. A missing or archived project is 404. */
  async summary(
    projectId: string,
    now: Date = new Date(),
  ): Promise<BudgetSummary> {
    const today = todayInTimeZone(
      this.config.getOrThrow<string>('APP_TIMEZONE'),
      now,
    );
    const months = trailingMonths(today.slice(0, 7), BUDGET_MONTHS);
    const windowStart = new Date(`${months[0]}-01T00:00:00.000Z`);
    const windowEnd = new Date(`${calendarMonth(today).lastDay}T00:00:00.000Z`);

    const project = await this.prisma.project.findFirst({
      where: { id: projectId, isArchived: false },
      select: {
        id: true,
        name: true,
        budget: true,
        startDate: true,
        endDate: true,
        status: true,
      },
    });
    if (!project) {
      notFound();
    }

    const [statusGroups, dateGroups, tasks, milestones, assignments] =
      await Promise.all([
        this.prisma.expense.groupBy({
          by: ['status', 'category'],
          where: { projectId, deletedAt: null },
          _sum: { amount: true },
          _count: { _all: true },
        }),
        this.prisma.expense.groupBy({
          by: ['expenseDate'],
          where: {
            projectId,
            deletedAt: null,
            status: { in: ['APPROVED', 'PENDING'] },
            expenseDate: { gte: windowStart, lte: windowEnd },
          },
          _sum: { amount: true },
        }),
        this.prisma.task.findMany({
          where: { projectId, deletedAt: null },
          select: { status: true, dueDate: true, milestoneId: true },
        }),
        this.prisma.milestone.findMany({
          where: { projectId },
          select: { id: true, targetDate: true },
        }),
        this.prisma.equipmentAssignment.findMany({
          where: { projectId, returnedAt: null },
          select: { equipment: { select: { quantity: true, unitCost: true } } },
        }),
      ]);

    // Expenses: approved, pending, per category, and counts per status.
    let approved = ZERO;
    let pending = ZERO;
    const byCategory = new Map<
      ExpenseCategoryValue,
      { approved: Prisma.Decimal; pending: Prisma.Decimal }
    >(
      EXPENSE_CATEGORIES.map((category) => [
        category,
        { approved: ZERO, pending: ZERO },
      ]),
    );
    const expenseCounts = { pending: 0, approved: 0, rejected: 0 };
    for (const group of statusGroups) {
      const amount = group._sum.amount ?? ZERO;
      const entry = byCategory.get(group.category);
      if (group.status === 'APPROVED') {
        approved = approved.plus(amount);
        expenseCounts.approved += group._count._all;
        if (entry) {
          entry.approved = entry.approved.plus(amount);
        }
      } else if (group.status === 'PENDING') {
        pending = pending.plus(amount);
        expenseCounts.pending += group._count._all;
        if (entry) {
          entry.pending = entry.pending.plus(amount);
        }
      } else {
        expenseCounts.rejected += group._count._all;
      }
    }
    const figures = budgetFigures({
      budget: project.budget,
      approved,
      pending,
    });

    const monthTotals = new Map<string, Prisma.Decimal>(
      months.map((month) => [month, ZERO]),
    );
    for (const group of dateGroups) {
      const month = toDateOnly(group.expenseDate).slice(0, 7);
      const current = monthTotals.get(month);
      if (current) {
        monthTotals.set(month, current.plus(group._sum.amount ?? ZERO));
      }
    }

    // Tasks, milestones and health (Sprint 2 3.1, 3.2, 3.4).
    const itemHealth: HealthStatus[] = [];
    let completedTasks = 0;
    let overdueTasks = 0;
    const milestoneTasks = new Map<string, { total: number; done: number }>();
    for (const task of tasks) {
      const dueDate = toDateOnly(task.dueDate);
      if (task.status === 'COMPLETED') {
        completedTasks += 1;
      }
      if (isTaskOverdue(dueDate, task.status, today)) {
        overdueTasks += 1;
      }
      itemHealth.push(taskHealth(dueDate, task.status, today));
      if (task.milestoneId) {
        const counts = milestoneTasks.get(task.milestoneId) ?? {
          total: 0,
          done: 0,
        };
        counts.total += 1;
        if (task.status === 'COMPLETED') {
          counts.done += 1;
        }
        milestoneTasks.set(task.milestoneId, counts);
      }
    }
    const milestoneStates = milestones.map((milestone) => {
      const counts = milestoneTasks.get(milestone.id);
      const targetDate = toDateOnly(milestone.targetDate);
      const isCompleted = isMilestoneComplete(
        counts?.done ?? 0,
        counts?.total ?? 0,
      );
      itemHealth.push(milestoneHealth(targetDate, isCompleted, today));
      return {
        isCompleted,
        isOverdue: !isCompleted && targetDate < today,
      };
    });

    // Equipment: open assignments only, for information (contract 11.1).
    let assignedQuantity = 0;
    let equipmentCost = ZERO;
    for (const assignment of assignments) {
      const { quantity, unitCost } = assignment.equipment;
      assignedQuantity += quantity;
      equipmentCost = equipmentCost.plus(unitCost.times(quantity));
    }

    const startDate = toDateOnly(project.startDate);
    const endDate = toDateOnly(project.endDate);

    return {
      projectId: project.id,
      projectName: project.name,
      currency: 'RM',
      today,
      budget: {
        total: toMoney(figures.total),
        approved: toMoney(figures.approved),
        pending: toMoney(figures.pending),
        spent: toMoney(figures.spent),
        remaining: toMoney(figures.remaining),
        percentUsed: toPercent(figures.percentUsed),
        remainingPercent: toPercent(figures.remainingPercent),
        alertLevel: figures.alertLevel,
      },
      progress: {
        completionPercent: completionPercent(completedTasks, tasks.length),
        totalTasks: tasks.length,
        completedTasks,
        overdueTasks,
      },
      milestones: milestoneCounts(milestoneStates),
      timeline: {
        startDate,
        endDate,
        daysRemaining: daysRemaining(endDate, today),
        elapsedPercent: elapsedPercent(startDate, endDate, today),
        isPastEndDate: isPastEndDate(endDate, today, project.status),
        healthStatus: projectHealth(itemHealth),
      },
      byCategory: EXPENSE_CATEGORIES.map((category) => {
        const entry = byCategory.get(category);
        const categoryApproved = entry?.approved ?? ZERO;
        const categoryPending = entry?.pending ?? ZERO;
        return {
          category,
          approved: toMoney(categoryApproved),
          pending: toMoney(categoryPending),
          total: toMoney(categoryApproved.plus(categoryPending)),
        };
      }),
      byMonth: months.map((month) => ({
        month,
        total: toMoney(monthTotals.get(month) ?? ZERO),
      })),
      equipment: {
        assignedQuantity,
        cost: toMoney(equipmentCost),
        deducted: false,
      },
      expenseCounts,
    };
  }

  /** Contract 11.2: the CSV text and its file name. */
  async exportCsv(
    projectId: string,
    now: Date = new Date(),
  ): Promise<{ filename: string; csv: string }> {
    const summary = await this.summary(projectId, now);
    const rows = await this.prisma.expense.findMany({
      where: { projectId, deletedAt: null },
      orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      select: {
        description: true,
        expenseDate: true,
        category: true,
        status: true,
        amount: true,
      },
    });
    const expenses: BudgetExportExpense[] = rows.map((row) => ({
      description: row.description,
      expenseDate: toDateOnly(row.expenseDate),
      category: row.category,
      status: row.status,
      amount: toMoney(row.amount),
    }));
    return {
      filename: `project-${projectId}-budget-summary-${summary.today}.csv`,
      csv: toBudgetCsv(summary, expenses),
    };
  }
}
