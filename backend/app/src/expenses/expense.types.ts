import type { ReadStatus } from '../generated/prisma/client.js';

/** The eight expense categories, in contract order (Sprint 3 §2). */
export const EXPENSE_CATEGORIES = [
  'MATERIALS',
  'LABOUR',
  'EQUIPMENT',
  'SUBCONTRACTOR',
  'TRANSPORT',
  'PERMITS_FEES',
  'PROFESSIONAL_SERVICES',
  'OTHER',
] as const;

export type ExpenseCategoryValue = (typeof EXPENSE_CATEGORIES)[number];

/** The three expense statuses, in contract order. */
export const EXPENSE_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;

export type ExpenseStatusValue = (typeof EXPENSE_STATUSES)[number];

/** Statuses an expense can be edited or deleted in (contract 10.3, 10.4). */
export const EDITABLE_EXPENSE_STATUSES: readonly ExpenseStatusValue[] = [
  'PENDING',
  'REJECTED',
];

export const EXPENSE_ORDERS = ['asc', 'desc'] as const;

export type ExpenseOrder = (typeof EXPENSE_ORDERS)[number];

/** Amount ceiling: the project budget maximum (contract 10.1). */
export const MAX_EXPENSE_AMOUNT = 999_999_999_999.99;
export const MAX_DESCRIPTION_LENGTH = 300;

/** Every expense message (Sprint 3 §17), defined once. */
export const EXPENSE_MESSAGES = {
  /** Not registered in `MESSAGE_CODES`: a plain `VALIDATION_FAILED`. */
  invalidDescription: 'Enter a description of up to 300 characters.',
  invalidAmount:
    'Enter an amount greater than 0 with no more than 2 decimal places.',
  invalidDate: 'Enter a valid expense date.',
  dateInFuture: 'The expense date cannot be in the future.',
  invalidCategory: 'Select a valid expense category.',
  invalidStatus: 'Select a valid status.',
  invalidOrder: 'Select a valid sort order.',
  nothingToUpdate: 'Provide at least one field to update.',
  locked: 'An approved expense cannot be changed.',
  recorded: 'Expense recorded and sent for approval.',
  updated: 'Expense updated.',
  updatedResubmitted: 'Expense updated and sent for approval again.',
  deleted: 'Expense deleted.',
  receiptUploaded: 'Receipt uploaded.',
  receiptUploadedResubmitted:
    'Receipt uploaded and expense sent for approval again.',
  receiptRemoved: 'Receipt removed.',
  receiptRemovedResubmitted:
    'Receipt removed and expense sent for approval again.',
} as const;

/** Contract 16.3 attachment fields on an expense. */
export interface ExpenseReceiptMeta {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  readStatus: ReadStatus;
}

/** Contract 16.1. */
export interface ExpenseResponse {
  id: string;
  projectId: string | null;
  projectName: string | null;
  description: string;
  /** RM, rounded half-up to 2 places. */
  amount: number;
  /** `YYYY-MM-DD`. */
  expenseDate: string;
  category: ExpenseCategoryValue;
  status: ExpenseStatusValue;
  /** True when `APPROVED`. */
  isLocked: boolean;
  submittedBy: string;
  submittedByName: string;
  decidedBy: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  rejectionReason: string | null;
  receipt: ExpenseReceiptMeta | null;
  createdAt: string;
  updatedAt: string;
}
