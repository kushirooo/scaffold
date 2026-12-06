export const DELAY_TARGET_TYPES = ['TASK', 'MILESTONE'] as const;
export const DELAY_CATEGORIES = [
  'RESOURCE_SHORTAGE',
  'SCOPE_CHANGE',
  'EXTERNAL_FACTOR',
  'TECHNICAL_ISSUE',
  'COMMUNICATION_DELAY',
  'OTHER',
] as const;

export type DelayTargetType = (typeof DELAY_TARGET_TYPES)[number];
export type DelayCategory = (typeof DELAY_CATEGORIES)[number];

export interface DelayLogResponse {
  id: string;
  projectId: string;
  targetType: DelayTargetType;
  targetId: string;
  category: DelayCategory;
  explanation: string | null;
  targetDateAtLog: string;
  loggedBy: string;
  createdAt: string;
}

export interface DelayHistoryItem extends DelayLogResponse {
  targetTitle: string;
  targetIsDeleted: boolean;
  loggedByName: string;
}

export interface DelayHistoryFilters {
  category?: DelayCategory;
  targetType?: DelayTargetType;
  targetId?: string;
}

export interface DelayCategoryCount {
  category: DelayCategory;
  count: number;
}

export interface DelayTargetTypeCount {
  targetType: DelayTargetType;
  count: number;
}

export interface RecurringDelayPattern {
  category: DelayCategory;
  targetType: DelayTargetType;
  count: number;
}

export interface DelayMonthlyCount {
  /** `YYYY-MM` in APP_TIMEZONE. */
  month: string;
  count: number;
}

export interface DelayTopTarget {
  targetType: DelayTargetType;
  targetId: string;
  targetTitle: string;
  targetIsDeleted: boolean;
  count: number;
}

export interface ProjectDelayAnalytics {
  projectId: string;
  totalDelayLogs: number;
  categoryCounts: DelayCategoryCount[];
  targetTypeCounts: DelayTargetTypeCount[];
  /** Exactly 6 months, oldest first, ending with the current month. */
  monthlyTrend: DelayMonthlyCount[];
  /** At most 5 most-logged targets. */
  topTargets: DelayTopTarget[];
  /** Category/target pairs logged at least twice in this project. */
  recurringPatterns: RecurringDelayPattern[];
}
