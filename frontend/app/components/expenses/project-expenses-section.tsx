'use client';

import { useCallback, useEffect, useReducer, useState } from 'react';
import {
  EXPENSE_CATEGORY_LABELS,
  EXPENSE_CATEGORY_OPTIONS,
  EXPENSE_STATUS_LABELS,
  type Expense,
  type ExpenseCategory,
  type ExpenseStatus,
} from '@/types/expenses';
import {
  deleteExpense,
  fetchAttachmentBlob,
  fetchGeneralExpenses,
  fetchProjectExpenses,
} from '@/services/expenseService';
import {
  canEditExpense,
  expenseFeedbackReducer,
  INITIAL_EXPENSE_FEEDBACK,
  isConflictError,
  formatRM,
  getExpenseStatusBadgeClass,
} from '@/lib/expenses';
import { ExpenseFormDialog } from './expense-form-dialog';

interface ProjectExpensesSectionProps {
  projectId?: string | null; // null/undefined = Admin general expenses mode
  title?: string;
  /** Called after every successful create, edit, delete, receipt upload or receipt removal. */
  onChanged?: () => void;
}

export function ProjectExpensesSection({
  projectId = null,
  title = 'Expenses',
  onChanged,
}: ProjectExpensesSectionProps) {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  // The key of the request whose result is in `expenses`; any mismatch means loading.
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [feedback, dispatch] = useReducer(
    expenseFeedbackReducer,
    INITIAL_EXPENSE_FEEDBACK,
  );
  const [toast, setToast] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<ExpenseStatus | ''>('');
  const [categoryFilter, setCategoryFilter] = useState<ExpenseCategory | ''>(
    '',
  );
  const [order, setOrder] = useState<'desc' | 'asc'>('desc');
  const [reloadTick, setReloadTick] = useState(0);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<{
    url: string;
    mimeType: string;
    fileName: string;
  } | null>(null);

  const loadExpenses = useCallback(() => {
    setReloadTick((t) => t + 1);
  }, []);

  const requestKey = JSON.stringify([
    projectId,
    statusFilter,
    categoryFilter,
    order,
    reloadTick,
  ]);
  // Loading from the first render of a new filter, so an old list never shows under it.
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    let active = true;
    const filters = {
      status: statusFilter || undefined,
      category: categoryFilter || undefined,
      order,
    };

    const request = projectId
      ? fetchProjectExpenses(projectId, filters)
      : fetchGeneralExpenses(filters);

    request
      .then((data) => {
        if (!active) return;
        setExpenses(data);
        dispatch({ type: 'load-succeeded' });
        setLoadedKey(requestKey);
      })
      .catch((err) => {
        if (!active) return;
        dispatch({
          type: 'load-failed',
          message:
            err instanceof Error ? err.message : 'Failed to load expenses.',
        });
        setExpenses([]);
        setLoadedKey(requestKey);
      });

    return () => {
      active = false;
    };
  }, [projectId, statusFilter, categoryFilter, order, reloadTick, requestKey]);

  useEffect(() => {
    return () => {
      if (receiptPreview?.url) URL.revokeObjectURL(receiptPreview.url);
    };
  }, [receiptPreview]);

  function handleSaved(_expense: Expense, message: string) {
    setToast(message);
    loadExpenses();
    onChanged?.();
  }

  async function handleDelete(expense: Expense) {
    if (!window.confirm(`Delete expense "${expense.description}"?`)) return;
    dispatch({ type: 'action-started' });
    setToast(null);
    try {
      const res = await deleteExpense(expense.id);
      setToast(res.message);
      loadExpenses();
      onChanged?.();
    } catch (err) {
      dispatch({
        type: 'action-failed',
        message:
          err instanceof Error ? err.message : 'Failed to delete expense.',
      });
      // 409 (e.g. EXPENSE_LOCKED): the row is stale, reload so it loses Edit and Delete.
      if (isConflictError(err)) {
        loadExpenses();
        onChanged?.();
      }
    }
  }

  async function handleViewReceipt(expense: Expense) {
    if (!expense.receipt) return;
    try {
      const { blob, mimeType } = await fetchAttachmentBlob(expense.receipt.id);
      const url = URL.createObjectURL(blob);
      setReceiptPreview({
        url,
        mimeType,
        fileName: expense.receipt.fileName,
      });
    } catch (err) {
      dispatch({
        type: 'action-failed',
        message: err instanceof Error ? err.message : 'Could not load receipt.',
      });
    }
  }

  function closeReceiptPreview() {
    if (receiptPreview?.url) URL.revokeObjectURL(receiptPreview.url);
    setReceiptPreview(null);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
        <button
          type="button"
          onClick={() => {
            setEditingExpense(null);
            setDialogOpen(true);
          }}
          className="rounded-lg bg-brand-navy px-4 py-2 text-sm font-medium text-white hover:bg-brand-navy-raised"
        >
          + Record Expense
        </button>
      </div>

      {toast && (
        <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          <span>{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="ml-4 text-emerald-700 hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {feedback.loadError && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {feedback.loadError}
        </div>
      )}

      {feedback.actionError && (
        <div
          role="alert"
          className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700"
        >
          <span>{feedback.actionError}</span>
          <button
            type="button"
            onClick={() => dispatch({ type: 'dismiss' })}
            className="ml-4 text-red-700 hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Filters & Sort */}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-gray-200 bg-white p-3">
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as ExpenseStatus | '')
          }
          className="rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-sm"
        >
          <option value="">All statuses</option>
          <option value="PENDING">Pending approval</option>
          <option value="APPROVED">Approved</option>
          <option value="REJECTED">Rejected</option>
        </select>

        <select
          aria-label="Filter by category"
          value={categoryFilter}
          onChange={(e) =>
            setCategoryFilter(e.target.value as ExpenseCategory | '')
          }
          className="rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-sm"
        >
          <option value="">All categories</option>
          {EXPENSE_CATEGORY_OPTIONS.map((cat) => (
            <option key={cat} value={cat}>
              {EXPENSE_CATEGORY_LABELS[cat]}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => setOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
          className="ml-auto rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          Date: {order === 'desc' ? 'Newest first ↓' : 'Oldest first ↑'}
        </button>
      </div>

      {loading ? (
        <p className="py-8 text-center text-sm text-gray-500">
          Loading expenses...
        </p>
      ) : expenses.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-500">
          No expenses recorded yet.
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden overflow-x-auto rounded-xl border border-gray-200 bg-white md:block">
            <table className="min-w-full divide-y divide-gray-200 text-sm">
              <thead className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Receipt</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {expenses.map((exp) => {
                  const editable = canEditExpense(exp);
                  return (
                    <tr key={exp.id} className="hover:bg-gray-50">
                      <td className="whitespace-nowrap px-4 py-3 text-gray-700">
                        {exp.expenseDate}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-gray-900">
                          {exp.description}
                        </div>
                        {exp.status === 'REJECTED' && exp.rejectionReason && (
                          <div className="mt-0.5 text-xs text-red-600">
                            Reason: {exp.rejectionReason}
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-gray-600">
                        {EXPENSE_CATEGORY_LABELS[exp.category]}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-medium text-gray-900">
                        {formatRM(exp.amount)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${getExpenseStatusBadgeClass(exp.status)}`}
                        >
                          {EXPENSE_STATUS_LABELS[exp.status]}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {exp.receipt ? (
                          <button
                            type="button"
                            onClick={() => handleViewReceipt(exp)}
                            className="text-xs font-medium text-brand-navy hover:underline"
                          >
                            View
                          </button>
                        ) : (
                          <span className="text-xs text-gray-400">—</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        {editable ? (
                          <div className="inline-flex gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingExpense(exp);
                                setDialogOpen(true);
                              }}
                              className="text-xs font-medium text-brand-navy hover:underline"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(exp)}
                              className="text-xs font-medium text-red-600 hover:underline"
                            >
                              Delete
                            </button>
                          </div>
                        ) : (
                          <span
                            className="text-xs text-gray-400"
                            title="Approved expenses are locked"
                          >
                            Locked
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards */}
          <div className="space-y-3 md:hidden">
            {expenses.map((exp) => {
              const editable = canEditExpense(exp);
              return (
                <div
                  key={exp.id}
                  className="rounded-xl border border-gray-200 bg-white p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-medium text-gray-900">
                        {exp.description}
                      </p>
                      <p className="text-xs text-gray-500">
                        {exp.expenseDate} ·{' '}
                        {EXPENSE_CATEGORY_LABELS[exp.category]}
                      </p>
                    </div>
                    <p className="shrink-0 font-semibold text-gray-900">
                      {formatRM(exp.amount)}
                    </p>
                  </div>
                  <div className="mt-2 flex items-center justify-between">
                    <span
                      className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${getExpenseStatusBadgeClass(exp.status)}`}
                    >
                      {EXPENSE_STATUS_LABELS[exp.status]}
                    </span>
                    <div className="flex gap-3 text-xs font-medium">
                      {exp.receipt && (
                        <button
                          type="button"
                          onClick={() => handleViewReceipt(exp)}
                          className="text-brand-navy hover:underline"
                        >
                          Receipt
                        </button>
                      )}
                      {editable ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingExpense(exp);
                              setDialogOpen(true);
                            }}
                            className="text-brand-navy hover:underline"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(exp)}
                            className="text-red-600 hover:underline"
                          >
                            Delete
                          </button>
                        </>
                      ) : (
                        <span className="text-gray-400">Locked</span>
                      )}
                    </div>
                  </div>
                  {exp.status === 'REJECTED' && exp.rejectionReason && (
                    <p className="mt-2 text-xs text-red-600">
                      Reason: {exp.rejectionReason}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      <ExpenseFormDialog
        key={`${dialogOpen}-${editingExpense?.id ?? 'new'}`}
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        onSaved={handleSaved}
        onConflict={() => {
          loadExpenses();
          onChanged?.();
        }}
        projectId={projectId}
        expense={editingExpense}
      />

      {receiptPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl rounded-xl bg-white p-4 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="truncate text-sm font-semibold text-gray-900">
                {receiptPreview.fileName}
              </h3>
              <button
                type="button"
                onClick={closeReceiptPreview}
                className="rounded-md px-2 py-1 text-sm text-gray-500 hover:bg-gray-100"
              >
                Close
              </button>
            </div>
            {receiptPreview.mimeType.startsWith('image/') ? (
              <img
                src={receiptPreview.url}
                alt={receiptPreview.fileName}
                className="max-h-[70vh] w-full rounded-lg object-contain"
              />
            ) : (
              <iframe
                src={receiptPreview.url}
                title={receiptPreview.fileName}
                className="h-[70vh] w-full rounded-lg border border-gray-200"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
