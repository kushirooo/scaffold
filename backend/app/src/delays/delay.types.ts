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

export interface ProjectDelayAnalytics {
  projectId: string;
  totalDelayLogs: number;
  categoryCounts: DelayCategoryCount[];
  targetTypeCounts: DelayTargetTypeCount[];
  /** Category/target pairs logged at least twice in this project. */
  recurringPatterns: RecurringDelayPattern[];
}
