import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BudgetSummaryService } from '../budget/budget-summary.service.js';
import {
  toMoney,
  toPercent,
  type BudgetFigures,
} from '../budget/budget.rules.js';
import {
  completionPercent as completionPercentOf,
  daysBetween,
  elapsedPercent,
  isPastEndDate,
} from '../budget/progress.rules.js';
import { apiError } from '../common/api-error.js';
import { toDateOnly, todayInTimeZone } from '../common/date.js';
import {
  DELAY_CATEGORIES,
  type DelayCategory,
  type DelayTargetType,
} from '../delays/delay.types.js';
import { isMilestoneComplete } from '../milestones/milestone.rules.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ApiTaskStatus } from '../tasks/task.types.js';
import {
  isTaskOverdue,
  milestoneCompletionPercent,
} from '../tasks/task.rules.js';
import {
  activeIndicators,
  allowedCauses,
  compareWorstFirst,
  delayFingerprint,
  recentCutoff,
  recurringPatterns,
  rulePrimaryCause,
  severityFor,
  spendAhead,
  type CategoryStat,
} from './delay-analysis.rules.js';
import {
  INDICATOR_ITEM_CAP,
  type DelayCause,
  type DelayIndicators,
  type DelaySeverityValue,
  type MissedMilestoneItem,
  type OverdueTaskItem,
} from './delay-analysis.types.js';

/** How many of the newest delay entries the snapshot carries. */
export const RECENT_LOG_LIMIT = 20;

/** An overdue task with the fields the analysis facts need. */
export interface OverdueTaskDetail extends OverdueTaskItem {
  status: ApiTaskStatus;
}

/** One delay entry for the analysis facts (contract 4.x, 13.3). */
export interface DelayLogDetail {
  id: string;
  /** `YYYY-MM-DD`, the day it was logged. */
  loggedOn: string;
  createdAt: Date;
  category: DelayCategory;
  targetType: DelayTargetType;
  targetId: string;
  /** A deleted target reads "Deleted task" or "Deleted milestone". */
  targetTitle: string;
  targetIsDeleted: boolean;
  explanation: string | null;
}

/**
 * Everything the delay analysis needs (cards 11a to 11c): the contract 13.1
 * payload, and the details behind it.
 */
export interface DelayIndicatorSnapshot {
  /** The contract 13.1 payload. */
  indicators: DelayIndicators;
  project: {
    id: string;
    name: string;
    /** The stored lifecycle status. */
    status: 'ACTIVE' | 'ON_HOLD' | 'COMPLETED';
    startDate: string;
    endDate: string;
    ownerId: string;
  };
  today: string;
  now: Date;
  /** Every overdue task, worst first. Not capped. */
  overdueTasks: OverdueTaskDetail[];
  /** Live task and milestone totals of the project. */
  totals: { tasks: number; completedTasks: number; milestones: number };
  /** Every missed milestone, worst first. Not capped. */
  missedMilestones: MissedMilestoneItem[];
  /**
   * The earliest milestone that is neither completed nor overdue, or null.
   * The fallback suggestions use it when no milestone was missed.
   */
  nextOpenMilestone: { id: string; name: string; targetDate: string } | null;
  /** The newest 20 delay entries, newest first. */
  recentLogs: DelayLogDetail[];
  /** The six categories, in enum order. */
  categoryStats: CategoryStat[];
  figures: BudgetFigures;
  completionPercent: number;
  severity: DelaySeverityValue;
  severityReasons: string[];
  /** The same reasons with no task or milestone names, for the model. */
  severityReasonsForModel: string[];
  allowedCauses: DelayCause[];
  /** The rule-based primary cause (4.7), for the fallback. */
  rulePrimaryCause: DelayCause | null;
}

function notFound(): never {
  throw apiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'The item was not found.');
}

/**
 * Delay indicators of one project (Sprint 3 contract 4.4, 4.5, 13.1).
 *
 * No access check lives here: the route checks the caller, and the AI
 * analysis and its job call `snapshot` for projects they have already
 * authorised. A missing or archived project is a 404.
 */
@Injectable()
export class DelayIndicatorsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly budget: BudgetSummaryService,
  ) {}

  async snapshot(
    projectId: string,
    now: Date = new Date(),
  ): Promise<DelayIndicatorSnapshot> {
    const today = todayInTimeZone(
      this.config.getOrThrow<string>('APP_TIMEZONE'),
      now,
    );
    const cutoff = recentCutoff(now);

    const project = await this.prisma.project.findFirst({
      where: { id: projectId, isArchived: false },
      select: {
        id: true,
        name: true,
        status: true,
        startDate: true,
        endDate: true,
        ownerId: true,
        budget: true,
      },
    });
    if (!project) {
      notFound();
    }

    const [figures, tasks, milestones, pairGroups, recentGroups, newestLogs] =
      await Promise.all([
        this.budget.figures(projectId, this.prisma, project),
        this.prisma.task.findMany({
          where: { projectId, deletedAt: null },
          select: {
            id: true,
            title: true,
            dueDate: true,
            status: true,
            milestoneId: true,
            assignee: { select: { fullName: true } },
            milestone: { select: { name: true } },
          },
        }),
        this.prisma.milestone.findMany({
          where: { projectId },
          select: { id: true, name: true, targetDate: true },
        }),
        this.prisma.projectDelayLog.groupBy({
          by: ['category', 'targetType'],
          where: { projectId },
          _count: { _all: true },
          _max: { createdAt: true },
        }),
        this.prisma.projectDelayLog.groupBy({
          by: ['category'],
          where: { projectId, createdAt: { gte: cutoff } },
          _count: { _all: true },
        }),
        this.prisma.projectDelayLog.findMany({
          where: { projectId },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: RECENT_LOG_LIMIT,
        }),
      ]);

    // Tasks: completion, overdue list and per-milestone counts.
    const milestoneTasks = new Map<string, { total: number; done: number }>();
    let completedTasks = 0;
    const overdueTasks: OverdueTaskDetail[] = [];
    for (const task of tasks) {
      const dueDate = toDateOnly(task.dueDate);
      if (task.status === 'COMPLETED') {
        completedTasks += 1;
      }
      if (isTaskOverdue(dueDate, task.status, today)) {
        overdueTasks.push({
          id: task.id,
          title: task.title,
          dueDate,
          daysLate: daysBetween(dueDate, today),
          assigneeName: task.assignee.fullName,
          milestoneName: task.milestone?.name ?? null,
          status: task.status,
        });
      }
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
    const completionPercent = completionPercentOf(completedTasks, tasks.length);

    // Milestones: completed by the live-task counts, overdue by Sprint 2 3.2.
    const missedMilestones: MissedMilestoneItem[] = [];
    let nextOpenMilestone: DelayIndicatorSnapshot['nextOpenMilestone'] = null;
    for (const milestone of milestones) {
      const counts = milestoneTasks.get(milestone.id) ?? { total: 0, done: 0 };
      const targetDate = toDateOnly(milestone.targetDate);
      if (
        !isMilestoneComplete(counts.done, counts.total) &&
        targetDate >= today &&
        (nextOpenMilestone === null ||
          targetDate < nextOpenMilestone.targetDate ||
          (targetDate === nextOpenMilestone.targetDate &&
            milestone.name < nextOpenMilestone.name))
      ) {
        nextOpenMilestone = {
          id: milestone.id,
          name: milestone.name,
          targetDate,
        };
      }
      if (
        !isMilestoneComplete(counts.done, counts.total) &&
        targetDate < today
      ) {
        missedMilestones.push({
          id: milestone.id,
          name: milestone.name,
          targetDate,
          daysLate: daysBetween(targetDate, today),
          completionPercent: milestoneCompletionPercent(
            counts.done,
            counts.total,
          ),
        });
      }
    }
    const byWorst = (
      left: { daysLate: number; id: string },
      right: { daysLate: number; id: string },
      titles: [string, string],
    ): number =>
      compareWorstFirst(
        { ...left, title: titles[0] },
        { ...right, title: titles[1] },
      );
    overdueTasks.sort((left, right) =>
      byWorst(left, right, [left.title, right.title]),
    );
    missedMilestones.sort((left, right) =>
      byWorst(left, right, [left.name, right.name]),
    );

    // Delay entries: counts per category, all time and recent.
    const recentByCategory = new Map(
      recentGroups.map((row) => [row.category, row._count._all]),
    );
    const categoryStats: CategoryStat[] = DELAY_CATEGORIES.map((category) => {
      const rows = pairGroups.filter((row) => row.category === category);
      const times = rows
        .map((row) => row._max.createdAt)
        .filter((time): time is Date => time !== null);
      return {
        category,
        total: rows.reduce((sum, row) => sum + row._count._all, 0),
        last30Days: recentByCategory.get(category) ?? 0,
        latest:
          times.length > 0
            ? new Date(Math.max(...times.map((time) => time.getTime())))
            : null,
      };
    });
    const totalDelayLogs = categoryStats.reduce(
      (sum, stat) => sum + stat.total,
      0,
    );
    const recentDelayCount = categoryStats.reduce(
      (sum, stat) => sum + stat.last30Days,
      0,
    );
    const recentLogs = await this.describeLogs(projectId, newestLogs);

    // Indicators, severity, causes, fingerprint.
    const startDate = toDateOnly(project.startDate);
    const endDate = toDateOnly(project.endDate);
    const pastEnd = isPastEndDate(endDate, today, project.status);
    const spend = spendAhead(figures, completionPercent);
    const active = activeIndicators({
      overdueTaskCount: overdueTasks.length,
      missedMilestoneCount: missedMilestones.length,
      isPastEndDate: pastEnd,
      remaining: figures.remaining,
      spendAheadActive: spend.isActive,
      recentDelayCount,
    });
    const percentUsed = toPercent(figures.percentUsed);
    const severityInput = {
      active,
      overdueTasks: overdueTasks.map((task) => ({
        title: task.title,
        daysLate: task.daysLate,
      })),
      missedMilestones: missedMilestones.map((milestone) => ({
        title: milestone.name,
        daysLate: milestone.daysLate,
      })),
      endDate,
      remaining: figures.remaining,
      spendAheadPoints: spend.points,
      percentUsed,
      completionPercent,
      recentDelayCount,
    };
    const { severity, severityReasons } = severityFor(severityInput);
    // The model gets the same reasons without names (G6): no user text
    // outside the facts.
    const severityReasonsForModel = severityFor(severityInput, {
      redactTitles: true,
    }).severityReasons;
    const allowed = allowedCauses(categoryStats, active);

    const indicators: DelayIndicators = {
      projectId: project.id,
      today,
      hasDelay: active.length > 0,
      active,
      fingerprint: delayFingerprint({
        active,
        overdueTaskIds: overdueTasks.map((task) => task.id),
        missedMilestoneIds: missedMilestones.map((milestone) => milestone.id),
        alertLevel: figures.alertLevel,
        recentDelayCount,
      }),
      overdueTasks: {
        count: overdueTasks.length,
        maxDaysLate: overdueTasks[0]?.daysLate ?? 0,
        items: overdueTasks
          .slice(0, INDICATOR_ITEM_CAP)
          .map(({ status: _status, ...item }) => item),
      },
      missedMilestones: {
        count: missedMilestones.length,
        items: missedMilestones.slice(0, INDICATOR_ITEM_CAP),
      },
      schedule: {
        endDate,
        isPastEndDate: pastEnd,
        elapsedPercent: elapsedPercent(startDate, endDate, today),
        completionPercent,
      },
      budget: {
        total: toMoney(figures.total),
        spent: toMoney(figures.spent),
        remaining: toMoney(figures.remaining),
        percentUsed,
        alertLevel: figures.alertLevel,
        isOverrun: figures.remaining.lt(0),
        spendAheadPoints: spend.points,
        isSpendAheadOfProgress: spend.isActive,
      },
      delayLogs: {
        total: totalDelayLogs,
        last30Days: recentDelayCount,
        byCategory: categoryStats.map((stat) => ({
          category: stat.category,
          count: stat.total,
          last30Days: stat.last30Days,
        })),
        recurring: recurringPatterns(
          pairGroups.map((row) => ({
            category: row.category,
            targetType: row.targetType,
            count: row._count._all,
          })),
        ),
      },
    };

    return {
      indicators,
      project: {
        id: project.id,
        name: project.name,
        status: project.status,
        startDate,
        endDate,
        ownerId: project.ownerId,
      },
      today,
      now,
      overdueTasks,
      totals: {
        tasks: tasks.length,
        completedTasks,
        milestones: milestones.length,
      },
      missedMilestones,
      nextOpenMilestone,
      recentLogs,
      categoryStats,
      figures,
      completionPercent,
      severity,
      severityReasons,
      severityReasonsForModel,
      allowedCauses: allowed,
      rulePrimaryCause: rulePrimaryCause(categoryStats, allowed),
    };
  }

  /** Resolve each entry's target title; a deleted target is marked as in US17. */
  private async describeLogs(
    projectId: string,
    logs: Array<{
      id: string;
      createdAt: Date;
      category: DelayCategory;
      targetType: DelayTargetType;
      targetId: string;
      explanation: string | null;
    }>,
  ): Promise<DelayLogDetail[]> {
    const idsOf = (type: DelayTargetType): string[] => [
      ...new Set(
        logs
          .filter((log) => log.targetType === type)
          .map((log) => log.targetId),
      ),
    ];
    const taskIds = idsOf('TASK');
    const milestoneIds = idsOf('MILESTONE');
    const [tasks, milestones] = await Promise.all([
      taskIds.length > 0
        ? this.prisma.task.findMany({
            where: { projectId, id: { in: taskIds } },
            select: { id: true, title: true, deletedAt: true },
          })
        : Promise.resolve([]),
      milestoneIds.length > 0
        ? this.prisma.milestone.findMany({
            where: { projectId, id: { in: milestoneIds } },
            select: { id: true, name: true },
          })
        : Promise.resolve([]),
    ]);
    const titles = new Map<string, { title: string; isDeleted: boolean }>();
    for (const task of tasks) {
      titles.set(`TASK:${task.id}`, {
        title: task.title,
        isDeleted: task.deletedAt !== null,
      });
    }
    for (const milestone of milestones) {
      titles.set(`MILESTONE:${milestone.id}`, {
        title: milestone.name,
        isDeleted: false,
      });
    }

    return logs.map((log) => {
      const info = titles.get(`${log.targetType}:${log.targetId}`);
      return {
        id: log.id,
        loggedOn: toDateOnly(log.createdAt),
        createdAt: log.createdAt,
        category: log.category,
        targetType: log.targetType,
        targetId: log.targetId,
        targetTitle: info?.title ?? `Deleted ${log.targetType.toLowerCase()}`,
        targetIsDeleted: info?.isDeleted ?? true,
        explanation: log.explanation,
      };
    });
  }
}
