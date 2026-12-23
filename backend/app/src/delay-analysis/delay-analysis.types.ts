import type { BudgetAlertLevel } from '../budget/budget.rules.js';
import type {
  DelayCategory,
  RecurringDelayPattern,
} from '../delays/delay.types.js';

/** The six delay indicators, in contract order (Sprint 3 4.5). */
export const DELAY_INDICATORS = [
  'OVERDUE_TASKS',
  'MISSED_MILESTONES',
  'PAST_END_DATE',
  'BUDGET_OVERRUN',
  'SPEND_AHEAD_OF_PROGRESS',
  'RECENT_DELAY_LOGS',
] as const;

export type DelayIndicatorCode = (typeof DELAY_INDICATORS)[number];

export const DELAY_INDICATOR_LABELS: Readonly<
  Record<DelayIndicatorCode, string>
> = {
  OVERDUE_TASKS: 'Overdue tasks',
  MISSED_MILESTONES: 'Missed milestones',
  PAST_END_DATE: 'Past the end date',
  BUDGET_OVERRUN: 'Over budget',
  SPEND_AHEAD_OF_PROGRESS: 'Spending ahead of progress',
  RECENT_DELAY_LOGS: 'Recent delays logged',
};

/** Worst first (Sprint 3 4.6). */
export const DELAY_SEVERITIES = [
  'CRITICAL',
  'HIGH',
  'MEDIUM',
  'LOW',
  'NONE',
] as const;

export type DelaySeverityValue = (typeof DELAY_SEVERITIES)[number];

export const DELAY_SEVERITY_LABELS: Readonly<
  Record<DelaySeverityValue, string>
> = {
  CRITICAL: 'Critical',
  HIGH: 'High',
  MEDIUM: 'Medium',
  LOW: 'Low',
  NONE: 'No delay',
};

/** The six Sprint 2 delay categories plus two derived causes (Sprint 3 2). */
export const DELAY_CAUSES = [
  'RESOURCE_SHORTAGE',
  'SCOPE_CHANGE',
  'EXTERNAL_FACTOR',
  'TECHNICAL_ISSUE',
  'COMMUNICATION_DELAY',
  'OTHER',
  'SCHEDULE_SLIPPAGE',
  'BUDGET_PRESSURE',
] as const;

export type DelayCause = (typeof DELAY_CAUSES)[number];

export const DELAY_CAUSE_LABELS: Readonly<Record<DelayCause, string>> = {
  RESOURCE_SHORTAGE: 'Resource Shortage',
  SCOPE_CHANGE: 'Scope Change',
  EXTERNAL_FACTOR: 'External Factor',
  TECHNICAL_ISSUE: 'Technical Issue',
  COMMUNICATION_DELAY: 'Communication Delay',
  OTHER: 'Other',
  SCHEDULE_SLIPPAGE: 'Schedule slippage',
  BUDGET_PRESSURE: 'Budget pressure',
};

export const SUGGESTION_ACTIONS = [
  'EDIT_TASK',
  'EDIT_MILESTONE',
  'EDIT_PROJECT',
  'MANAGE_TEAM',
  'LOG_DELAY',
  'REVIEW_EXPENSES',
] as const;

export type SuggestionAction = (typeof SUGGESTION_ACTIONS)[number];

export const SUGGESTION_ACTION_LABELS: Readonly<
  Record<SuggestionAction, string>
> = {
  EDIT_TASK: 'Edit task',
  EDIT_MILESTONE: 'Edit milestone',
  EDIT_PROJECT: 'Edit project dates or budget',
  MANAGE_TEAM: 'Manage team',
  LOG_DELAY: 'Log a delay',
  REVIEW_EXPENSES: 'Review expenses',
};

/** A delay entry in the last 30 days counts as recent (contract 4.5). */
export const RECENT_DELAY_DAYS = 30;
/** `items` lists in the response are capped here (contract 13.1). */
export const INDICATOR_ITEM_CAP = 10;
/** A task or milestone more than this many days late is severe (4.6). */
export const SEVERE_DAYS_LATE = 14;
/** Spending is "ahead of progress" from this many percentage points (4.5). */
export const SPEND_AHEAD_POINTS = 20;

export interface OverdueTaskItem {
  id: string;
  title: string;
  /** `YYYY-MM-DD`. */
  dueDate: string;
  daysLate: number;
  assigneeName: string;
  milestoneName: string | null;
}

export interface MissedMilestoneItem {
  id: string;
  name: string;
  /** `YYYY-MM-DD`. */
  targetDate: string;
  daysLate: number;
  completionPercent: number;
}

/** Contract 13.1 and 16.7. */
export interface DelayIndicators {
  projectId: string;
  today: string;
  hasDelay: boolean;
  active: DelayIndicatorCode[];
  fingerprint: string;
  overdueTasks: {
    count: number;
    maxDaysLate: number;
    items: OverdueTaskItem[];
  };
  missedMilestones: {
    count: number;
    items: MissedMilestoneItem[];
  };
  schedule: {
    endDate: string;
    isPastEndDate: boolean;
    elapsedPercent: number;
    completionPercent: number;
  };
  budget: {
    total: number;
    spent: number;
    remaining: number;
    percentUsed: number | null;
    alertLevel: BudgetAlertLevel;
    isOverrun: boolean;
    spendAheadPoints: number | null;
    isSpendAheadOfProgress: boolean;
  };
  delayLogs: {
    total: number;
    last30Days: number;
    byCategory: Array<{
      category: DelayCategory;
      count: number;
      last30Days: number;
    }>;
    recurring: RecurringDelayPattern[];
  };
}
