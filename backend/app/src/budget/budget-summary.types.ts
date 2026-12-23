import type { HealthStatus } from '../dashboard/dashboard.types.js';
import type {
  ExpenseCategoryValue,
  ExpenseStatusValue,
} from '../expenses/expense.types.js';
import type { BudgetAlertLevel } from './budget.rules.js';

/** Contract 11.1 and 16.4. Money is a number rounded half-up to 2 places. */
export interface BudgetSummary {
  projectId: string;
  projectName: string;
  currency: 'RM';
  /** The current day in `APP_TIMEZONE`, `YYYY-MM-DD`. */
  today: string;
  budget: {
    total: number;
    approved: number;
    pending: number;
    spent: number;
    remaining: number;
    percentUsed: number | null;
    remainingPercent: number | null;
    alertLevel: BudgetAlertLevel;
  };
  progress: {
    completionPercent: number;
    totalTasks: number;
    completedTasks: number;
    overdueTasks: number;
  };
  milestones: {
    total: number;
    completed: number;
    overdue: number;
    onTrack: number;
  };
  timeline: {
    startDate: string;
    endDate: string;
    daysRemaining: number;
    elapsedPercent: number;
    isPastEndDate: boolean;
    healthStatus: HealthStatus;
  };
  /** All 8 categories, in enum order. */
  byCategory: Array<{
    category: ExpenseCategoryValue;
    approved: number;
    pending: number;
    total: number;
  }>;
  /** Exactly 6 months, oldest first. */
  byMonth: Array<{ month: string; total: number }>;
  equipment: {
    assignedQuantity: number;
    cost: number;
    /** Always false: equipment cost is never part of `spent`. */
    deducted: false;
  };
  expenseCounts: { pending: number; approved: number; rejected: number };
}

/** One expense line of the CSV export. */
export interface BudgetExportExpense {
  description: string;
  /** `YYYY-MM-DD`. */
  expenseDate: string;
  category: ExpenseCategoryValue;
  status: ExpenseStatusValue;
  amount: number;
}
