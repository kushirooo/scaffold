export type BudgetAlertLevel = 'NONE' | 'BELOW_25' | 'BELOW_10' | 'EXHAUSTED';

export type ExpenseCategory =
  | 'MATERIALS'
  | 'LABOUR'
  | 'EQUIPMENT'
  | 'SUBCONTRACTOR'
  | 'TRANSPORT'
  | 'PERMITS_FEES'
  | 'PROFESSIONAL_SERVICES'
  | 'OTHER';

export type ProjectHealthStatus = 'RED' | 'YELLOW' | 'GREEN';

export interface BudgetNumbers {
  total: number;
  approved: number;
  pending: number;
  spent: number;
  remaining: number;
  percentUsed: number | null;
  remainingPercent: number | null;
  alertLevel: BudgetAlertLevel;
}

export interface BudgetProgress {
  completionPercent: number;
  totalTasks: number;
  completedTasks: number;
  overdueTasks: number;
}

export interface BudgetMilestones {
  total: number;
  completed: number;
  overdue: number;
  onTrack: number;
}

export interface BudgetTimeline {
  startDate: string;
  endDate: string;
  daysRemaining: number;
  elapsedPercent: number;
  isPastEndDate: boolean;
  healthStatus: ProjectHealthStatus;
}

export interface BudgetByCategory {
  category: ExpenseCategory;
  approved: number;
  pending: number;
  total: number;
}

export interface BudgetByMonth {
  month: string; // YYYY-MM
  total: number;
}

export interface BudgetEquipmentInfo {
  assignedQuantity: number;
  cost: number;
  deducted: boolean; // always false per contract §11.1
}

export interface BudgetExpenseCounts {
  pending: number;
  approved: number;
  rejected: number;
}

export interface BudgetSummary {
  projectId: string;
  projectName: string;
  currency: string;
  today: string;
  budget: BudgetNumbers;
  progress: BudgetProgress;
  milestones: BudgetMilestones;
  timeline: BudgetTimeline;
  byCategory: BudgetByCategory[];
  byMonth: BudgetByMonth[];
  equipment: BudgetEquipmentInfo;
  expenseCounts: BudgetExpenseCounts;
}

