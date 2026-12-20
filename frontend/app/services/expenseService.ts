import { apiRequest } from '@/lib/api';
import type {
  ApprovalQueueFilters,
  ApproveExpenseInput,
  CreateExpenseInput,
  Expense,
  ExpenseApprovalItem,
  ExpenseListFilters,
  ExpenseMutationResponse,
  RejectExpenseInput,
  UpdateExpenseInput,
} from '@/types/expenses';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? '';

function buildQuery(params: Record<string, string | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) search.set(key, value);
  }
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

// --- PM: Project Expenses (10.1, 10.2) ---

export async function createProjectExpense(
  projectId: string,
  input: CreateExpenseInput
): Promise<ExpenseMutationResponse<Expense>> {
  return apiRequest<ExpenseMutationResponse<Expense>>(
    `/projects/${projectId}/expenses`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    }
  );
}

export async function fetchProjectExpenses(
  projectId: string,
  filters: ExpenseListFilters = {}
): Promise<Expense[]> {
  const query = buildQuery({
    status: filters.status,
    category: filters.category,
    order: filters.order,
  });
  const res = await apiRequest<{ data: Expense[] }>(
    `/projects/${projectId}/expenses${query}`,
    { method: 'GET', cache: 'no-store' }
  );
  return res.data;
}

// --- Owner (PM for project, Admin for general): Edit & Delete (10.3, 10.4) ---

export async function updateExpense(
  expenseId: string,
  input: UpdateExpenseInput
): Promise<ExpenseMutationResponse<Expense>> {
  return apiRequest<ExpenseMutationResponse<Expense>>(
    `/expenses/${expenseId}`,
    {
      method: 'PATCH',
      body: JSON.stringify(input),
    }
  );
}

export async function deleteExpense(
  expenseId: string
): Promise<ExpenseMutationResponse<{ id: string }>> {
  return apiRequest<ExpenseMutationResponse<{ id: string }>>(
    `/expenses/${expenseId}`,
    { method: 'DELETE' }
  );
}

// --- Receipts (10.5, 10.6, 9.2) ---

export async function uploadExpenseReceipt(
  expenseId: string,
  file: File
): Promise<ExpenseMutationResponse<Expense>> {
  const formData = new FormData();
  formData.append('file', file);

  // Do not set Content-Type; browser adds multipart boundary automatically.
  return apiRequest<ExpenseMutationResponse<Expense>>(
    `/expenses/${expenseId}/receipt`,
    {
      method: 'POST',
      body: formData,
    }
  );
}

export async function deleteExpenseReceipt(
  expenseId: string
): Promise<ExpenseMutationResponse<Expense>> {
  return apiRequest<ExpenseMutationResponse<Expense>>(
    `/expenses/${expenseId}/receipt`,
    { method: 'DELETE' }
  );
}

export async function fetchAttachmentBlob(
  attachmentId: string
): Promise<{ blob: Blob; mimeType: string }> {
  const res = await fetch(`${API_BASE_URL}/attachments/${attachmentId}`, {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
  });

  if (!res.ok) {
    let message = 'Failed to load attachment.';
    try {
      const errBody = await res.json();
      if (errBody?.message) message = errBody.message;
    } catch {
      // ignore non-JSON error bodies
    }
    throw new Error(message);
  }

  const blob = await res.blob();
  const mimeType =
    res.headers.get('Content-Type') || blob.type || 'application/octet-stream';
  return { blob, mimeType };
}

// --- Admin: General Expenses (10.7) ---

export async function createGeneralExpense(
  input: CreateExpenseInput
): Promise<ExpenseMutationResponse<Expense>> {
  return apiRequest<ExpenseMutationResponse<Expense>>('/expenses/general', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function fetchGeneralExpenses(
  filters: ExpenseListFilters = {}
): Promise<Expense[]> {
  const query = buildQuery({
    status: filters.status,
    category: filters.category,
    order: filters.order,
  });
  const res = await apiRequest<{ data: Expense[] }>(
    `/expenses/general${query}`,
    { method: 'GET', cache: 'no-store' }
  );
  return res.data;
}

// --- Admin: Approval Queue, Approve & Reject (10.8, 10.9, 10.10) ---

export async function fetchApprovalQueue(
  filters: ApprovalQueueFilters = {}
): Promise<ExpenseApprovalItem[]> {
  const query = buildQuery({
    status: filters.status,
    projectId: filters.projectId,
  });
  const res = await apiRequest<{ data: ExpenseApprovalItem[] }>(
    `/expenses/approvals${query}`,
    { method: 'GET', cache: 'no-store' }
  );
  return res.data;
}

export async function approveExpense(
  expenseId: string,
  input: ApproveExpenseInput
): Promise<ExpenseMutationResponse<Expense>> {
  return apiRequest<ExpenseMutationResponse<Expense>>(
    `/expenses/${expenseId}/approve`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    }
  );
}

export async function rejectExpense(
  expenseId: string,
  input: RejectExpenseInput
): Promise<ExpenseMutationResponse<Expense>> {
  return apiRequest<ExpenseMutationResponse<Expense>>(
    `/expenses/${expenseId}/reject`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    }
  );
}