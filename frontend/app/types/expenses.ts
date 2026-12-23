/** Shared expense and budget alert enums used by US08 and US09. */
export type ExpenseCategory =
  | 'MATERIALS'
  | 'LABOUR'
  | 'EQUIPMENT'
  | 'SUBCONTRACTOR'
  | 'TRANSPORT'
  | 'PERMITS_FEES'
  | 'PROFESSIONAL_SERVICES'
  | 'OTHER';

export type BudgetAlertLevel = 'NONE' | 'BELOW_25' | 'BELOW_10' | 'EXHAUSTED';

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  MATERIALS: 'Materials',
  LABOUR: 'Labour',
  EQUIPMENT: 'Equipment',
  SUBCONTRACTOR: 'Subcontractor',
  TRANSPORT: 'Transport',
  PERMITS_FEES: 'Permits & fees',
  PROFESSIONAL_SERVICES: 'Professional services',
  OTHER: 'Other',
};

/** Existing US08 category order, shared so consumers do not repeat the enum list. */
export const EXPENSE_CATEGORY_OPTIONS: readonly ExpenseCategory[] = [
  'MATERIALS',
  'LABOUR',
  'EQUIPMENT',
  'SUBCONTRACTOR',
  'TRANSPORT',
  'PERMITS_FEES',
  'PROFESSIONAL_SERVICES',
  'OTHER',
];

export const BUDGET_ALERT_LEVEL_LABELS: Record<BudgetAlertLevel, string> = {
  NONE: 'On budget',
  BELOW_25: 'Under 25% left',
  BELOW_10: 'Under 10% left',
  EXHAUSTED: 'Budget used up',
};

/** Existing US09 name, pointing to the shared label map rather than copying it. */
export const BUDGET_ALERT_LABELS = BUDGET_ALERT_LEVEL_LABELS;
