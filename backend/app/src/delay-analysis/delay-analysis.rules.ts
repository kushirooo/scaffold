import { createHash } from 'node:crypto';
import { quoteTitle } from '../ai/guardrails/sanitize.js';
import {
  formatRm,
  toPercent,
  type BudgetAlertLevel,
  type BudgetFigures,
} from '../budget/budget.rules.js';
import type { Prisma } from '../generated/prisma/client.js';
import {
  DELAY_CATEGORIES,
  DELAY_TARGET_TYPES,
  type DelayCategory,
  type DelayTargetType,
  type RecurringDelayPattern,
} from '../delays/delay.types.js';
import {
  DELAY_CAUSES,
  DELAY_INDICATORS,
  RECENT_DELAY_DAYS,
  SEVERE_DAYS_LATE,
  SPEND_AHEAD_POINTS,
  type DelayCause,
  type DelayIndicatorCode,
  type DelaySeverityValue,
} from './delay-analysis.types.js';

/**
 * Pure delay rules (Sprint 3 contract 4.5, 4.6, 4.7). Nothing here reads the
 * clock or the database.
 */

const DAY_MS = 86_400_000;

/**
 * "The last 30 days" (4.5) is a rolling window: an entry is recent when its
 * `createdAt` is at or after `now − 30 × 24 h`. Entry 29 days ago is in, 31
 * days ago is out. This is decided for the project; the contract does not
 * say whether the window follows calendar days.
 */
export function recentCutoff(now: Date): Date {
  return new Date(now.getTime() - RECENT_DELAY_DAYS * DAY_MS);
}

export function isRecentDelay(createdAt: Date, now: Date): boolean {
  return createdAt.getTime() >= recentCutoff(now).getTime();
}

export interface SpendAhead {
  isActive: boolean;
  /** `percentUsed − completionPercent`, half-up to 1 place; null for budget 0. */
  points: number | null;
}

/**
 * Spending runs ahead of progress when `spent × 100 ÷ budget − completion` is
 * at least 20. The test is exact: it multiplies out instead of dividing, and
 * never uses a rounded percentage. `points` is for display only.
 */
export function spendAhead(
  figures: Pick<BudgetFigures, 'total' | 'spent' | 'percentUsed'>,
  completionPercent: number,
): SpendAhead {
  if (figures.total.lte(0) || figures.percentUsed === null) {
    return { isActive: false, points: null };
  }
  const gap = figures.spent
    .times(100)
    .minus(figures.total.times(completionPercent));
  return {
    isActive: gap.gte(figures.total.times(SPEND_AHEAD_POINTS)),
    points: toPercent(figures.percentUsed.minus(completionPercent)),
  };
}

export interface IndicatorInput {
  overdueTaskCount: number;
  missedMilestoneCount: number;
  isPastEndDate: boolean;
  remaining: Prisma.Decimal;
  spendAheadActive: boolean;
  recentDelayCount: number;
}

/** The active indicators, in the fixed contract order. */
export function activeIndicators(input: IndicatorInput): DelayIndicatorCode[] {
  const flags: Record<DelayIndicatorCode, boolean> = {
    OVERDUE_TASKS: input.overdueTaskCount > 0,
    MISSED_MILESTONES: input.missedMilestoneCount > 0,
    PAST_END_DATE: input.isPastEndDate,
    BUDGET_OVERRUN: input.remaining.lt(0),
    SPEND_AHEAD_OF_PROGRESS: input.spendAheadActive,
    RECENT_DELAY_LOGS: input.recentDelayCount > 0,
  };
  return DELAY_INDICATORS.filter((code) => flags[code]);
}

export interface LateItem {
  title: string;
  daysLate: number;
}

export interface SeverityInput {
  active: readonly DelayIndicatorCode[];
  /** Overdue tasks, with `title`. */
  overdueTasks: readonly LateItem[];
  /** Missed milestones, with the milestone name as `title`. */
  missedMilestones: readonly LateItem[];
  endDate: string;
  remaining: Prisma.Decimal;
  spendAheadPoints: number | null;
  percentUsed: number | null;
  completionPercent: number;
  recentDelayCount: number;
}

export interface SeverityResult {
  severity: DelaySeverityValue;
  severityReasons: string[];
}

export function days(count: number): string {
  return `${count} ${count === 1 ? 'day' : 'days'}`;
}

/** The item that is latest; ties go to the title that sorts first. */
function worstOf(items: readonly LateItem[]): LateItem | undefined {
  return [...items].sort(
    (left, right) =>
      right.daysLate - left.daysLate || left.title.localeCompare(right.title),
  )[0];
}

/**
 * "1 task is overdue: "Pour slab" by 12 days." With `redact`, the title is
 * left out, so the sentence holds no text that a user wrote.
 */
export function overdueSentence(
  noun: 'task' | 'milestone',
  items: readonly LateItem[],
  redact = false,
): string {
  const worst = worstOf(items);
  if (!worst) {
    return '';
  }
  if (items.length === 1) {
    return redact
      ? `1 ${noun} is overdue by ${days(worst.daysLate)}.`
      : `1 ${noun} is overdue: ${quoteTitle(worst.title)} by ${days(worst.daysLate)}.`;
  }
  return redact
    ? `${items.length} ${noun}s are overdue. The worst is ${days(worst.daysLate)} late.`
    : `${items.length} ${noun}s are overdue. The worst, ${quoteTitle(worst.title)}, is ${days(worst.daysLate)} late.`;
}

export function overBudgetBy(remaining: Prisma.Decimal): string {
  return `RM ${formatRm(remaining.abs())}`;
}

/**
 * Severity from the table of 4.6. The first row that matches wins. The
 * reasons are one plain sentence for each condition of that row that matched.
 */
export function severityFor(
  input: SeverityInput,
  options: { redactTitles?: boolean } = {},
): SeverityResult {
  const redact = options.redactTitles ?? false;
  const named = (noun: 'Task' | 'Milestone', title: string): string =>
    redact ? `A ${noun.toLowerCase()}` : `${noun} ${quoteTitle(title)}`;
  const has = (code: DelayIndicatorCode): boolean =>
    input.active.includes(code);
  const worstMilestone = worstOf(input.missedMilestones);
  const worstTask = worstOf(input.overdueTasks);
  const reasons: string[] = [];

  // CRITICAL
  if (has('PAST_END_DATE')) {
    reasons.push(
      `The project is past its end date (${input.endDate}) and is not completed.`,
    );
  }
  if (worstMilestone && worstMilestone.daysLate > SEVERE_DAYS_LATE) {
    reasons.push(
      `${named('Milestone', worstMilestone.title)} is ${days(worstMilestone.daysLate)} late.`,
    );
  }
  if (
    has('BUDGET_OVERRUN') &&
    (has('OVERDUE_TASKS') || has('MISSED_MILESTONES'))
  ) {
    reasons.push(
      `The project is over budget by ${overBudgetBy(input.remaining)} while work is overdue.`,
    );
  }
  if (reasons.length > 0) {
    return { severity: 'CRITICAL', severityReasons: reasons };
  }

  // HIGH
  if (has('MISSED_MILESTONES')) {
    reasons.push(overdueSentence('milestone', input.missedMilestones, redact));
  }
  if (input.overdueTasks.length >= 3) {
    reasons.push(`${input.overdueTasks.length} tasks are overdue.`);
  }
  if (worstTask && worstTask.daysLate > SEVERE_DAYS_LATE) {
    reasons.push(
      `${named('Task', worstTask.title)} is ${days(worstTask.daysLate)} late.`,
    );
  }
  if (has('BUDGET_OVERRUN')) {
    reasons.push(
      `The project is over budget by ${overBudgetBy(input.remaining)}.`,
    );
  }
  if (reasons.length > 0) {
    return { severity: 'HIGH', severityReasons: reasons };
  }

  // MEDIUM
  if (has('OVERDUE_TASKS')) {
    reasons.push(overdueSentence('task', input.overdueTasks, redact));
  }
  if (has('SPEND_AHEAD_OF_PROGRESS')) {
    const points = (input.spendAheadPoints ?? 0).toFixed(1);
    const used = (input.percentUsed ?? 0).toFixed(1);
    reasons.push(
      `Spending is ${points} points ahead of progress (${used}% of the budget used, ${input.completionPercent}% of tasks done).`,
    );
  }
  if (input.recentDelayCount >= 2) {
    reasons.push(
      `${input.recentDelayCount} delays were logged in the last ${RECENT_DELAY_DAYS} days.`,
    );
  }
  if (reasons.length > 0) {
    return { severity: 'MEDIUM', severityReasons: reasons };
  }

  // LOW: only a single recent delay entry is left.
  if (input.active.length > 0) {
    return {
      severity: 'LOW',
      severityReasons: [
        `${input.recentDelayCount} ${input.recentDelayCount === 1 ? 'delay was' : 'delays were'} logged in the last ${RECENT_DELAY_DAYS} days.`,
      ],
    };
  }

  return { severity: 'NONE', severityReasons: [] };
}

export interface CategoryStat {
  category: DelayCategory;
  /** All time. */
  total: number;
  last30Days: number;
  /** Time of the newest entry of this category, or null. */
  latest: Date | null;
}

/**
 * The causes that the facts support (4.7): each category with an entry, then
 * `SCHEDULE_SLIPPAGE` and `BUDGET_PRESSURE` when an indicator supports them.
 * In `DELAY_CAUSES` order.
 */
export function allowedCauses(
  stats: readonly CategoryStat[],
  active: readonly DelayIndicatorCode[],
): DelayCause[] {
  const withEntries = new Set(
    stats.filter((stat) => stat.total > 0).map((stat) => stat.category),
  );
  const slippage = (
    ['OVERDUE_TASKS', 'MISSED_MILESTONES', 'PAST_END_DATE'] as const
  ).some((code) => active.includes(code));
  const pressure = (
    ['BUDGET_OVERRUN', 'SPEND_AHEAD_OF_PROGRESS'] as const
  ).some((code) => active.includes(code));

  return DELAY_CAUSES.filter((cause) => {
    if (cause === 'SCHEDULE_SLIPPAGE') {
      return slippage;
    }
    if (cause === 'BUDGET_PRESSURE') {
      return pressure;
    }
    return withEntries.has(cause);
  });
}

/** Most entries first; a tie goes to the newest entry, then enum order. */
function topCategory(
  stats: readonly CategoryStat[],
  countOf: (stat: CategoryStat) => number,
): DelayCategory | null {
  const ranked = stats
    .filter((stat) => countOf(stat) > 0)
    .sort(
      (left, right) =>
        countOf(right) - countOf(left) ||
        (right.latest?.getTime() ?? 0) - (left.latest?.getTime() ?? 0) ||
        DELAY_CATEGORIES.indexOf(left.category) -
          DELAY_CATEGORIES.indexOf(right.category),
    );
  return ranked[0]?.category ?? null;
}

/**
 * The cause the fallback picks (4.7), in this order: the category with the
 * most entries in the last 30 days; `SCHEDULE_SLIPPAGE`; `BUDGET_PRESSURE`;
 * the category with the most entries overall; null.
 */
export function rulePrimaryCause(
  stats: readonly CategoryStat[],
  allowed: readonly DelayCause[],
): DelayCause | null {
  return (
    topCategory(stats, (stat) => stat.last30Days) ??
    (allowed.includes('SCHEDULE_SLIPPAGE') ? 'SCHEDULE_SLIPPAGE' : null) ??
    (allowed.includes('BUDGET_PRESSURE') ? 'BUDGET_PRESSURE' : null) ??
    topCategory(stats, (stat) => stat.total)
  );
}

export interface FingerprintInput {
  active: readonly DelayIndicatorCode[];
  overdueTaskIds: readonly string[];
  missedMilestoneIds: readonly string[];
  alertLevel: BudgetAlertLevel;
  recentDelayCount: number;
}

/**
 * SHA-256 (hex) of the delay picture (4.5). It changes only when the picture
 * changes: titles, dates and amounts are not part of it. Keys are in this
 * exact order.
 */
export function delayFingerprint(input: FingerprintInput): string {
  const canonical = JSON.stringify({
    active: [...input.active].sort(),
    overdueTaskIds: [...input.overdueTaskIds].sort(),
    missedMilestoneIds: [...input.missedMilestoneIds].sort(),
    alertLevel: input.alertLevel,
    recentDelayCount: input.recentDelayCount,
  });
  return createHash('sha256').update(canonical).digest('hex');
}

/**
 * Sprint 2 11.3 `recurringPatterns`: category and target-type pairs with 2 or
 * more entries, count descending, then category order, then target-type order.
 */
export function recurringPatterns(
  rows: ReadonlyArray<{
    category: DelayCategory;
    targetType: DelayTargetType;
    count: number;
  }>,
): RecurringDelayPattern[] {
  return rows
    .filter((row) => row.count >= 2)
    .sort(
      (left, right) =>
        right.count - left.count ||
        DELAY_CATEGORIES.indexOf(left.category) -
          DELAY_CATEGORIES.indexOf(right.category) ||
        DELAY_TARGET_TYPES.indexOf(left.targetType) -
          DELAY_TARGET_TYPES.indexOf(right.targetType),
    )
    .map((row) => ({
      category: row.category,
      targetType: row.targetType,
      count: row.count,
    }));
}

/** `daysLate` descending, then title, then id: worst first (13.1). */
export function compareWorstFirst(
  left: { daysLate: number; title: string; id: string },
  right: { daysLate: number; title: string; id: string },
): number {
  return (
    right.daysLate - left.daysLate ||
    left.title.localeCompare(right.title) ||
    (left.id < right.id ? -1 : left.id > right.id ? 1 : 0)
  );
}

/** An automatic analysis waits this long after the newest one (contract 4.8). */
export const AUTO_ANALYSIS_MIN_AGE_MS = 6 * 60 * 60 * 1000;

export type AutoAnalysisDecision =
  'NO_DELAY' | 'SAME_FINGERPRINT' | 'TOO_SOON' | 'RUN';

/**
 * Steps 2 to 4 of contract 4.8, for one project: nothing to analyse; the
 * newest analysis (of any trigger) saw the same picture; or it is less than
 * 6 hours old, so the next run tries again. At exactly 6 hours it runs.
 */
export function autoAnalysisDecision(
  hasDelay: boolean,
  newest: { fingerprint: string; createdAt: Date } | null,
  fingerprint: string,
  now: Date,
): AutoAnalysisDecision {
  if (!hasDelay) {
    return 'NO_DELAY';
  }
  if (newest === null) {
    return 'RUN';
  }
  if (newest.fingerprint === fingerprint) {
    return 'SAME_FINGERPRINT';
  }
  return now.getTime() - newest.createdAt.getTime() < AUTO_ANALYSIS_MIN_AGE_MS
    ? 'TOO_SOON'
    : 'RUN';
}
