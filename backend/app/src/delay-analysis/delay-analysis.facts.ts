import { ALERT_LEVEL_LABELS } from '../budget/budget.labels.js';
import { formatRm, toPercent } from '../budget/budget.rules.js';
import {
  FactRegistry,
  quoteTitle,
  sanitizeText,
  type Fact,
} from '../ai/guardrails/index.js';
import { days, overBudgetBy, overdueSentence } from './delay-analysis.rules.js';
import {
  DELAY_CAUSE_LABELS,
  DELAY_INDICATORS,
  RECENT_DELAY_DAYS,
  type DelayIndicatorCode,
} from './delay-analysis.types.js';
import type { DelayIndicatorSnapshot } from './delay-indicators.service.js';

/** About 6,000 tokens of facts (contract 5.3). */
export const FACT_BUDGET_CHARS = 24_000;

/** The caps of contract 13.3 step 4. */
export const MAX_TASK_FACTS = 10;
export const MAX_MILESTONE_FACTS = 10;
export const MAX_DELAY_LOG_FACTS = 20;

const TASK_STATUS_LABELS: Readonly<Record<string, string>> = {
  PENDING: 'Pending',
  IN_PROGRESS: 'In Progress',
  COMPLETED: 'Completed',
};

const PROJECT_STATUS_LABELS: Readonly<Record<string, string>> = {
  ACTIVE: 'Active',
  ON_HOLD: 'On Hold',
  COMPLETED: 'Completed',
};

/** Higher stays longer when the facts are too large (contract 5.3). */
const FACT_PRIORITY: Readonly<Record<string, number>> = {
  PROJECT: 100,
  INDICATOR: 90,
  BUDGET: 80,
  MILESTONE: 60,
  TASK: 50,
  DELAY_LOG: 40,
};

export function factPriority(fact: Fact): number {
  return FACT_PRIORITY[fact.type] ?? 0;
}

/** The facts of one analysis and where each one came from. */
export interface AnalysisFacts {
  registry: FactRegistry;
  projectFactId: string;
  budgetFactId: string;
  /** The `INDICATOR` fact of each active indicator. */
  indicatorFactIds: Map<DelayIndicatorCode, string>;
  /** `TASK` and `MILESTONE` facts, by record ID. */
  taskFactIds: Map<string, string>;
  milestoneFactIds: Map<string, string>;
  /** `DELAY_LOG` fact IDs by category, newest first. */
  delayLogFactIds: Map<string, string[]>;
  /** The record title behind each `PROJECT`, `TASK` and `MILESTONE` fact. */
  titles: Map<string, string>;
}

/** The sentence of one active indicator (contract 5.3 examples). */
export function indicatorText(
  code: DelayIndicatorCode,
  snapshot: DelayIndicatorSnapshot,
): string {
  switch (code) {
    case 'OVERDUE_TASKS':
      return overdueSentence(
        'task',
        snapshot.overdueTasks.map((task) => ({
          title: task.title,
          daysLate: task.daysLate,
        })),
      );
    case 'MISSED_MILESTONES':
      return overdueSentence(
        'milestone',
        snapshot.missedMilestones.map((milestone) => ({
          title: milestone.name,
          daysLate: milestone.daysLate,
        })),
      );
    case 'PAST_END_DATE':
      return `The project is past its end date (${snapshot.project.endDate}) and is not completed.`;
    case 'BUDGET_OVERRUN':
      return `The project is over budget by ${overBudgetBy(snapshot.figures.remaining)}.`;
    case 'SPEND_AHEAD_OF_PROGRESS': {
      const budget = snapshot.indicators.budget;
      return `Spending is ${(budget.spendAheadPoints ?? 0).toFixed(1)} points ahead of progress (${(budget.percentUsed ?? 0).toFixed(1)}% of the budget used, ${snapshot.completionPercent}% of tasks done).`;
    }
    case 'RECENT_DELAY_LOGS': {
      const count = snapshot.indicators.delayLogs.last30Days;
      return `${count} ${count === 1 ? 'delay was' : 'delays were'} logged in the last ${RECENT_DELAY_DAYS} days.`;
    }
  }
}

/**
 * Builds the facts of one analysis (contract 13.3 step 4): the project, one
 * fact per active indicator, the worst overdue tasks and missed milestones,
 * the newest delay entries and the budget. Text that users wrote only ever
 * appears inside quotes in a fact. No database ID, email or user ID is in a
 * fact's text. The registry keeps the map from fact ID to record.
 */
export function buildAnalysisFacts(
  snapshot: DelayIndicatorSnapshot,
): AnalysisFacts {
  const registry = new FactRegistry();
  const projectId = snapshot.project.id;
  const titles = new Map<string, string>();
  const overdueMilestones = snapshot.missedMilestones.length;

  const projectFactId = registry.add(
    'PROJECT',
    `Project ${quoteTitle(snapshot.project.name)}: ${PROJECT_STATUS_LABELS[snapshot.project.status] ?? snapshot.project.status}, ${snapshot.project.startDate} to ${snapshot.project.endDate}, ${snapshot.totals.tasks} tasks (${snapshot.totals.completedTasks} done, ${snapshot.overdueTasks.length} overdue), ${snapshot.totals.milestones} milestones (${overdueMilestones} overdue).`,
    { recordType: 'PROJECT', id: projectId, projectId },
  );
  titles.set(projectFactId, snapshot.project.name);

  const indicatorFactIds = new Map<DelayIndicatorCode, string>();
  for (const code of DELAY_INDICATORS) {
    if (snapshot.indicators.active.includes(code)) {
      indicatorFactIds.set(
        code,
        registry.add('INDICATOR', indicatorText(code, snapshot)),
      );
    }
  }

  const taskFactIds = new Map<string, string>();
  for (const task of snapshot.overdueTasks.slice(0, MAX_TASK_FACTS)) {
    const milestone = task.milestoneName
      ? `, milestone ${quoteTitle(task.milestoneName)}`
      : '';
    const id = registry.add(
      'TASK',
      `Task ${quoteTitle(task.title)}: ${TASK_STATUS_LABELS[task.status] ?? task.status}, due ${task.dueDate}, ${days(task.daysLate)} overdue, assigned to ${sanitizeText(task.assigneeName, 80)}${milestone}.`,
      { recordType: 'TASK', id: task.id, projectId },
    );
    taskFactIds.set(task.id, id);
    titles.set(id, task.title);
  }

  const milestoneFactIds = new Map<string, string>();
  for (const milestone of snapshot.missedMilestones.slice(
    0,
    MAX_MILESTONE_FACTS,
  )) {
    const id = registry.add(
      'MILESTONE',
      `Milestone ${quoteTitle(milestone.name)}: target ${milestone.targetDate}, ${days(milestone.daysLate)} overdue, ${milestone.completionPercent}% of its tasks done.`,
      { recordType: 'MILESTONE', id: milestone.id, projectId },
    );
    milestoneFactIds.set(milestone.id, id);
    titles.set(id, milestone.name);
  }

  const delayLogFactIds = new Map<string, string[]>();
  for (const log of snapshot.recentLogs.slice(0, MAX_DELAY_LOG_FACTS)) {
    const kind = log.targetType.toLowerCase();
    const unknown = log.targetTitle === `Deleted ${kind}`;
    const target = unknown
      ? `a deleted ${kind}`
      : `${log.targetIsDeleted ? 'deleted ' : ''}${kind} ${quoteTitle(log.targetTitle)}`;
    const note = log.explanation
      ? ` Note: ${quoteTitle(log.explanation, 160)}`
      : '';
    const id = registry.add(
      'DELAY_LOG',
      `Delay logged ${log.loggedOn} on ${target}: ${DELAY_CAUSE_LABELS[log.category]}.${note}`,
      { recordType: 'DELAY_LOG', id: log.id, projectId },
    );
    delayLogFactIds.set(log.category, [
      ...(delayLogFactIds.get(log.category) ?? []),
      id,
    ]);
  }

  const { figures } = snapshot;
  const percentLeft = toPercent(figures.remainingPercent);
  const budgetFactId = registry.add(
    'BUDGET',
    `Budget RM ${formatRm(figures.total)}; spent RM ${formatRm(figures.spent)} (approved RM ${formatRm(figures.approved)}, pending RM ${formatRm(figures.pending)}); remaining RM ${formatRm(figures.remaining)}${percentLeft === null ? '' : ` (${percentLeft.toFixed(1)}%)`}; alert level: ${ALERT_LEVEL_LABELS[figures.alertLevel].toLowerCase()}.`,
    { recordType: 'BUDGET', id: projectId, projectId },
  );

  registry.fitToBudget(FACT_BUDGET_CHARS, factPriority);

  return {
    registry,
    projectFactId,
    budgetFactId,
    indicatorFactIds,
    taskFactIds,
    milestoneFactIds,
    delayLogFactIds,
    titles,
  };
}
