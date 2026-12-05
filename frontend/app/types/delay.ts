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
  targetType: DelayTargetType;
  targetId: string;
  targetTitle: string;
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