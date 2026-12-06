export type DelayTargetType = 'TASK' | 'MILESTONE';

export type DelayCategory =
  | 'RESOURCE_SHORTAGE'
  | 'SCOPE_CHANGE'
  | 'EXTERNAL_FACTOR'
  | 'TECHNICAL_ISSUE'
  | 'COMMUNICATION_DELAY'
  | 'OTHER';

export interface CreateDelayInput {
  targetType: DelayTargetType;
  targetId: string;
  category: DelayCategory;
  explanation?: string;
}

export interface DelayLog {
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

export interface DelayHistoryItem {
  id: string;
  projectId: string;
  targetType: DelayTargetType;
  targetId: string;
  targetTitle: string;
  targetIsDeleted: boolean;
  category: DelayCategory;
  explanation: string | null;
  targetDateAtLog: string;
  loggedBy: string;
  loggedByName: string;
  createdAt: string;
}

export interface DelayMutationResult {
  message: string;
  data: DelayLog;
}

export interface DelayHistoryResponse {
  data: DelayHistoryItem[];
}

export interface DelayCategoryCount {
  category: DelayCategory;
  count: number;
}

export interface DelayTargetTypeCount {
  targetType: DelayTargetType;
  count: number;
}

export interface DelayRecurringPattern {
  category: DelayCategory;
  targetType: DelayTargetType;
  count: number;
}

export interface DelayMonthlyCount {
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

export interface DelayAnalyticsData {
  projectId: string;
  totalDelayLogs: number;
  categoryCounts: DelayCategoryCount[];
  targetTypeCounts: DelayTargetTypeCount[];
  recurringPatterns: DelayRecurringPattern[];
  monthlyTrend: DelayMonthlyCount[];
  topTargets: DelayTopTarget[];
}

export interface DelayAnalyticsResponse {
  data: DelayAnalyticsData;
}
