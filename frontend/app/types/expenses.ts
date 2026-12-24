export type ExpenseCategory =
  | 'MATERIALS'
  | 'LABOUR'
  | 'EQUIPMENT'
  | 'SUBCONTRACTOR'
  | 'TRANSPORT'
  | 'PERMITS_FEES'
  | 'PROFESSIONAL_SERVICES'
  | 'OTHER';

export type ExpenseStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export type BudgetAlertLevel = 'NONE' | 'BELOW_25' | 'BELOW_10' | 'EXHAUSTED';

export type ReadStatus = 'PENDING' | 'DONE' | 'FAILED' | 'SKIPPED';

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

export const EXPENSE_CATEGORY_OPTIONS: readonly ExpenseCategory[] = [
  'MATERIALS',
  'LABOUR',
  'EQUIPMENT',
  'SUBCONTRACTOR',
  'TRANSPORT',
  'PERMITS_FEES',
  'PROFESSIONAL_SERVICES',
  'OTHER',
] as const;

export const EXPENSE_STATUS_LABELS: Record<ExpenseStatus, string> = {
  PENDING: 'Pending approval',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
};

export const BUDGET_ALERT_LEVEL_LABELS: Record<BudgetAlertLevel, string> = {
  NONE: 'On budget',
  BELOW_25: 'Under 25% left',
  BELOW_10: 'Under 10% left',
  EXHAUSTED: 'Budget used up',
};

export interface AttachmentMeta {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  readStatus: ReadStatus;
}

export interface Expense {
  id: string;
  projectId: string | null;
  projectName: string | null;
  description: string;
  amount: number;
  expenseDate: string; // YYYY-MM-DD
  category: ExpenseCategory;
  status: ExpenseStatus;
  isLocked: boolean;
  submittedBy: string;
  submittedByName: string;
  decidedBy: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  rejectionReason: string | null;
  receipt: AttachmentMeta | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseApprovalProjectSummary {
  id: string;
  name: string;
  budget: number;
  spent: number;
  remaining: number;
  alertLevel: BudgetAlertLevel;
}

export interface ExpenseApprovalItem extends Expense {
  project: ExpenseApprovalProjectSummary | null;
}

export interface CreateExpenseInput {
  description: string;
  amount: number;
  expenseDate: string; // YYYY-MM-DD
  category: ExpenseCategory;
}

export type UpdateExpenseInput = Partial<CreateExpenseInput>;

export interface ExpenseListFilters {
  status?: ExpenseStatus;
  category?: ExpenseCategory;
  order?: 'asc' | 'desc';
}

export interface ApprovalQueueFilters {
  status?: ExpenseStatus;
  projectId?: string;
}

export interface ApproveExpenseInput {
  expectedUpdatedAt: string;
}

export interface RejectExpenseInput {
  expectedUpdatedAt: string;
  reason: string;
}

export interface ExpenseMutationResponse<T = Expense> {
  message: string;
  data: T;
}