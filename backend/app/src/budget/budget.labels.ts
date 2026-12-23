import type { HealthStatus } from '../dashboard/dashboard.types.js';
import type {
  ExpenseCategoryValue,
  ExpenseStatusValue,
} from '../expenses/expense.types.js';
import type { BudgetAlertLevel } from './budget.rules.js';

/** Display labels of Sprint 3 contract 2 and Sprint 2 contract 2. */
export const EXPENSE_CATEGORY_LABELS: Readonly<
  Record<ExpenseCategoryValue, string>
> = {
  MATERIALS: 'Materials',
  LABOUR: 'Labour',
  EQUIPMENT: 'Equipment',
  SUBCONTRACTOR: 'Subcontractor',
  TRANSPORT: 'Transport',
  PERMITS_FEES: 'Permits & fees',
  PROFESSIONAL_SERVICES: 'Professional services',
  OTHER: 'Other',
};

export const EXPENSE_STATUS_LABELS: Readonly<
  Record<ExpenseStatusValue, string>
> = {
  PENDING: 'Pending approval',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
};

export const ALERT_LEVEL_LABELS: Readonly<Record<BudgetAlertLevel, string>> = {
  NONE: 'On budget',
  BELOW_25: 'Under 25% left',
  BELOW_10: 'Under 10% left',
  EXHAUSTED: 'Budget used up',
};

export const HEALTH_LABELS: Readonly<Record<HealthStatus, string>> = {
  RED: 'Urgent',
  YELLOW: 'Attention needed',
  GREEN: 'On track',
};
