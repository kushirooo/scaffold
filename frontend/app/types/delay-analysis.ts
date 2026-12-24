/** US11 delay analysis types. Shapes follow Sprint3_API_Contract.md v1.2 §13.1, §16.7 and §16.8. */
import type { AiSource, Fact } from './ai';
import type { DelayCategory, DelayTargetType } from './delay';

export type DelaySeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'NONE';

export type DelayIndicator =
  | 'OVERDUE_TASKS'
  | 'MISSED_MILESTONES'
  | 'PAST_END_DATE'
  | 'BUDGET_OVERRUN'
  | 'SPEND_AHEAD_OF_PROGRESS'
  | 'RECENT_DELAY_LOGS';

/** The six `DelayCategory` values plus two derived causes (§2). */
export type DelayCause =
  DelayCategory | 'SCHEDULE_SLIPPAGE' | 'BUDGET_PRESSURE';

export type SuggestionAction =
  | 'EDIT_TASK'
  | 'EDIT_MILESTONE'
  | 'EDIT_PROJECT'
  | 'MANAGE_TEAM'
  | 'LOG_DELAY'
  | 'REVIEW_EXPENSES';

export type AnalysisTrigger = 'AUTO' | 'MANUAL';

export type SuggestionTargetType = 'TASK' | 'MILESTONE' | 'PROJECT';

export type DelayBudgetAlertLevel =
  'NONE' | 'BELOW_25' | 'BELOW_10' | 'EXHAUSTED';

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

/** `GET /projects/:projectId/delay-indicators` (§13.1, §16.7). */
export interface DelayIndicators {
  projectId: string;
  today: string;
  hasDelay: boolean;
  active: DelayIndicator[];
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
    alertLevel: DelayBudgetAlertLevel;
    isOverrun: boolean;
    spendAheadPoints: number | null;
    isSpendAheadOfProgress: boolean;
  };
  delayLogs: {
    total: number;
    last30Days: number;
    byCategory: {
      category: DelayCategory;
      count: number;
      last30Days: number;
    }[];
    recurring: {
      category: DelayCategory;
      targetType: DelayTargetType;
      count: number;
    }[];
  };
}

export interface DelayAnalysisCause {
  code: DelayCause;
  label: string;
  explanation: string;
  /** Fact IDs. */
  evidence: string[];
}

export interface DelayAnalysisFactor {
  cause: DelayCause;
  label: string;
  text: string;
  evidence: string[];
}

export interface DelayAnalysisSuggestion {
  text: string;
  actionType: SuggestionAction;
  targetType: SuggestionTargetType;
  targetId: string;
  targetTitle: string;
  factorIndex: number;
  evidence: string[];
}

/** One stored analysis (§16.8). */
export interface DelayAnalysis {
  id: string;
  projectId: string;
  trigger: AnalysisTrigger;
  severity: DelaySeverity;
  severityReasons: string[];
  primaryCause: DelayAnalysisCause | null;
  factors: DelayAnalysisFactor[];
  suggestions: DelayAnalysisSuggestion[];
  explanation: string;
  indicators: DelayIndicators;
  facts: Fact[];
  source: AiSource;
  model: string | null;
  generatedAt: string;
  requestedByName: string | null;
}
