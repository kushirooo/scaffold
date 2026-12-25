'use client';

import { useCallback, useEffect, useReducer, useState } from 'react';
import {
  BUDGET_ALERT_LEVEL_LABELS,
  EXPENSE_CATEGORY_LABELS,
  EXPENSE_STATUS_LABELS,
  type ExpenseApprovalItem,
  type ExpenseStatus,
} from '@/types/expenses';
import {
  approveExpense,
  fetchApprovalQueue,
  fetchAttachmentBlob,
  rejectExpense,
} from '@/services/expenseService';
import {
  expenseFeedbackReducer,
  INITIAL_EXPENSE_FEEDBACK,
  isConflictError,
  formatRM,
  getExpenseStatusBadgeClass,
  validateRejectionReason,
} from '@/lib/expenses';

export function AdminApprovalQueue() {
  const [items, setItems] = useState<ExpenseApprovalItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<ExpenseStatus>('PENDING');
  // The key of the request whose result is in `items`; any mismatch means loading.
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [feedback, dispatch] = useReducer(
    expenseFeedbackReducer,
    INITIAL_EXPENSE_FEEDBACK,
  );
  const [toast, setToast] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [rejectTarget, setRejectTarget] = useState<ExpenseApprovalItem | null>(
    null,
  );
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState<string | null>(null);

  const [receiptPreview, setReceiptPreview] = useState<{
    url: string;
    mimeType: string;
    fileName: string;
  } | null>(null);

  const loadQueue = useCallback(() => {
    setReloadTick((t) => t + 1);
  }, []);

  const requestKey = `${statusFilter}:${reloadTick}`;
  // Loading from the first render of a new filter, so an old list never shows under it.
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    let active = true;
    fetchApprovalQueue({ status: statusFilter })
      .then((data) => {
        if (!active) return;
        setItems(data);
        dispatch({ type: 'load-succeeded' });
        setLoadedKey(requestKey);
      })
      .catch((err) => {
        if (!active) return;
        dispatch({
          type: 'load-failed',
          message:
            err instanceof Error
              ? err.message
              : 'Failed to load approval queue.',
        });
        setItems([]);
        setLoadedKey(requestKey);
      });

    return () => {
      active = false;
    };
  }, [statusFilter, reloadTick, requestKey]);

  useEffect(() => {
    return () => {
      if (receiptPreview?.url) URL.revokeObjectURL(receiptPreview.url);
    };
  }, [receiptPreview]);

  async function handleApprove(item: ExpenseApprovalItem) {
    setBusyId(item.id);
    dispatch({ type: 'action-started' });
    setToast(null);
    try {
      const res = await approveExpense(item.id, {
        expectedUpdatedAt: item.updatedAt,
      });
      setToast(res.message);
      loadQueue();
    } catch (err) {
      dispatch({
        type: 'action-failed',
        message:
          err instanceof Error
            ? err.message
            : 'Could not approve expense. It may have changed—please reload.',
      });
      // On 409 the cached updatedAt is stale; reload the queue either way.
      loadQueue();
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmReject() {
    if (!rejectTarget) return;
    const validationErr = validateRejectionReason(rejectReason);
    if (validationErr) {
      setRejectError(validationErr);
      return;
    }

    setBusyId(rejectTarget.id);
    setRejectError(null);
    dispatch({ type: 'action-started' });
    setToast(null);
    try {
      const res = await rejectExpense(rejectTarget.id, {
        expectedUpdatedAt: rejectTarget.updatedAt,
        reason: rejectReason.trim(),
      });
      setToast(res.message);
      setRejectTarget(null);
      setRejectReason('');
      loadQueue();
    } catch (err) {
      if (isConflictError(err)) {
        // Another admin decided it, or the PM edited it: drop the stale modal,
        // show the backend message on the page and reload the queue.
        setRejectTarget(null);
        setRejectReason('');
        dispatch({
          type: 'action-failed',
          message: err instanceof Error ? err.message : 'Expense changed.',
        });
      } else {
        setRejectError(
          err instanceof Error
            ? err.message
            : 'Could not reject expense. It may have changed—please reload.',
        );
      }
      loadQueue();
    } finally {
      setBusyId(null);
    }
  }

  async function handleViewReceipt(item: ExpenseApprovalItem) {
    if (!item.receipt) return;
    try {
      const { blob, mimeType } = await fetchAttachmentBlob(item.receipt.id);
      const url = URL.createObjectURL(blob);
      setReceiptPreview({
        url,
        mimeType,
        fileName: item.receipt.fileName,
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
        <div className="flex items-center gap-2">
          {(['PENDING', 'APPROVED', 'REJECTED'] as ExpenseStatus[]).map(
            (st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium ${
                  statusFilter === st
                    ? 'bg-brand-navy text-white'
                    : 'border border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
                }`}
              >
                {EXPENSE_STATUS_LABELS[st]}
              </button>
            ),
          )}
        </div>

        <button
          type="button"
          onClick={loadQueue}
          disabled={loading}
          className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          Refresh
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

      {loading ? (
        <p className="py-8 text-center text-sm text-gray-500">
          Loading approval queue...
        </p>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-500">
          No {EXPENSE_STATUS_LABELS[statusFilter].toLowerCase()} expenses found.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const isBusy = busyId === item.id;
            return (
              <div
                key={item.id}
                className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-gray-900">
                        {item.description}
                      </span>
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${getExpenseStatusBadgeClass(item.status)}`}
                      >
                        {EXPENSE_STATUS_LABELS[item.status]}
                      </span>
                    </div>
                    <p className="text-xs text-gray-500">
                      {item.project
                        ? `Project: ${item.project.name}`
                        : 'General Expense (Admin)'}{' '}
                      · {EXPENSE_CATEGORY_LABELS[item.category]} ·{' '}
                      {item.expenseDate} · Submitted by {item.submittedByName}
                    </p>
                  </div>

                  <p className="text-lg font-bold text-gray-900">
                    {formatRM(item.amount)}
                  </p>
                </div>

                {item.project && (
                  <div className="mt-3 flex flex-wrap gap-4 rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-700">
                    <span>
                      Budget: <strong>{formatRM(item.project.budget)}</strong>
                    </span>
                    <span>
                      Spent: <strong>{formatRM(item.project.spent)}</strong>
                    </span>
                    <span>
                      Remaining:{' '}
                      <strong>{formatRM(item.project.remaining)}</strong>
                    </span>
                    <span>
                      Alert:{' '}
                      <strong>
                        {BUDGET_ALERT_LEVEL_LABELS[item.project.alertLevel]}
                      </strong>
                    </span>
                  </div>
                )}

                {item.status === 'REJECTED' && item.rejectionReason && (
                  <p className="mt-2 text-xs text-red-600">
                    Rejection reason: {item.rejectionReason}
                  </p>
                )}

                {item.decidedByName && item.decidedAt && (
                  <p className="mt-2 text-xs text-gray-500">
                    Decided by {item.decidedByName} on{' '}
                    {new Date(item.decidedAt).toLocaleString('en-MY')}
                  </p>
                )}

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-2">
                  <div>
                    {item.receipt ? (
                      <button
                        type="button"
                        onClick={() => handleViewReceipt(item)}
                        className="text-xs font-medium text-brand-navy hover:underline"
                      >
                        View Receipt ({item.receipt.fileName})
                      </button>
                    ) : (
                      <span className="text-xs text-gray-400">
                        No receipt attached
                      </span>
                    )}
                  </div>

                  {item.status === 'PENDING' && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setRejectTarget(item);
                          setRejectReason('');
                          setRejectError(null);
                        }}
                        className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                      >
                        Reject
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleApprove(item)}
                        className="rounded-lg bg-brand-navy px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-navy-raised disabled:opacity-50"
                      >
                        {isBusy ? 'Approving...' : 'Approve'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Reject Reason Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl"
          >
            <h3 className="text-base font-semibold text-gray-900">
              Reject Expense
            </h3>
            <p className="mt-1 text-sm text-gray-600">
              {rejectTarget.description} ({formatRM(rejectTarget.amount)})
            </p>

            <label
              htmlFor="reject-reason"
              className="mt-4 mb-1 block text-sm font-medium text-gray-700"
            >
              Reason for rejection *
            </label>
            <textarea
              id="reject-reason"
              rows={3}
              maxLength={500}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Explain why this expense is rejected..."
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-red-500 focus:outline-none focus:ring-1 focus:ring-red-500"
            />
            {rejectError && (
              <p className="mt-1 text-xs text-red-600">{rejectError}</p>
            )}

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                disabled={busyId === rejectTarget.id}
                onClick={() => setRejectTarget(null)}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === rejectTarget.id}
                onClick={handleConfirmReject}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
              >
                {busyId === rejectTarget.id ? 'Rejecting...' : 'Confirm Reject'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Receipt Preview Modal */}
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
