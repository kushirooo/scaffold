import { toDateOnly } from '../common/date.js';
import type { Prisma } from '../generated/prisma/client.js';
import { toAmountNumber } from './expense.rules.js';
import type { ExpenseResponse } from './expense.types.js';

/**
 * The columns every expense response needs. It never selects the attachment
 * `data` bytes or `extractedText` (contract 16.3).
 */
export const EXPENSE_SELECT = {
  id: true,
  projectId: true,
  description: true,
  amount: true,
  expenseDate: true,
  category: true,
  status: true,
  submittedBy: true,
  submittedByName: true,
  decidedBy: true,
  decidedByName: true,
  decidedAt: true,
  rejectionReason: true,
  receiptId: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
  project: { select: { name: true, ownerId: true, isArchived: true } },
  receipt: {
    select: {
      id: true,
      fileName: true,
      mimeType: true,
      sizeBytes: true,
      readStatus: true,
    },
  },
} satisfies Prisma.ExpenseSelect;

export type ExpenseRow = Prisma.ExpenseGetPayload<{
  select: typeof EXPENSE_SELECT;
}>;

/** Contract 16.1. */
export function toExpenseResponse(row: ExpenseRow): ExpenseResponse {
  return {
    id: row.id,
    projectId: row.projectId,
    projectName: row.project?.name ?? null,
    description: row.description,
    amount: toAmountNumber(row.amount),
    expenseDate: toDateOnly(row.expenseDate),
    category: row.category,
    status: row.status,
    isLocked: row.status === 'APPROVED',
    submittedBy: row.submittedBy,
    submittedByName: row.submittedByName,
    decidedBy: row.decidedBy,
    decidedByName: row.decidedByName,
    decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
    rejectionReason: row.rejectionReason,
    receipt: row.receipt
      ? {
          id: row.receipt.id,
          fileName: row.receipt.fileName,
          mimeType: row.receipt.mimeType,
          sizeBytes: row.receipt.sizeBytes,
          readStatus: row.receipt.readStatus,
        }
      : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
