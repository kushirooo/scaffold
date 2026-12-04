
'use client';

import { useEffect, useState } from 'react';
import { fetchEquipmentStatusHistory } from '@/services/equipmentService';
import type {
  EquipmentStatus,
  EquipmentStatusHistory,
} from '@/types/equipment';

interface StatusHistoryDialogProps {
  equipmentId: string;
  equipmentName: string;
  onClose: () => void;
}

function statusLabel(status: EquipmentStatus | null): string {
  if (!status) return 'New Equipment';

  const labels: Record<EquipmentStatus, string> = {
    AVAILABLE: 'Available',
    IN_USE: 'In Use',
    MAINTENANCE: 'Maintenance',
    DECOMMISSIONED: 'Decommissioned',
  };

  return labels[status];
}

function statusClasses(status: EquipmentStatus): string {
  switch (status) {
    case 'AVAILABLE':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'IN_USE':
      return 'bg-blue-50 text-blue-700 border-blue-200';
    case 'MAINTENANCE':
      return 'bg-violet-50 text-violet-700 border-violet-200';
    case 'DECOMMISSIONED':
      return 'bg-slate-100 text-slate-600 border-slate-300';
  }
}

function formatDateTime(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleString('en-MY', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function StatusHistoryDialog({
  equipmentId,
  equipmentName,
  onClose,
}: StatusHistoryDialogProps) {
  const [history, setHistory] = useState<EquipmentStatusHistory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let cancelled = false;

    const loadHistory = async () => {
      setLoading(true);
      setError(null);

      try {
        const result = await fetchEquipmentStatusHistory(equipmentId);

        if (!cancelled) {
          setHistory(result);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load equipment status history.',
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void loadHistory();

    return () => {
      cancelled = true;
    };
  }, [equipmentId, retryCount]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="status-history-title"
        className="w-full max-w-2xl max-h-[85vh] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 p-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Equipment records
            </p>

            <h2
              id="status-history-title"
              className="mt-1 text-xl font-semibold text-slate-900"
            >
              Status Change History
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              {equipmentName}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close status history"
            className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            ✕
          </button>
        </div>

        {/* Content */}
        <div className="max-h-[65vh] overflow-y-auto p-6">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-16">
              <span className="h-7 w-7 animate-spin rounded-full border-2 border-slate-200 border-t-[#142b50]" />
              <p className="mt-3 text-sm text-slate-500">
                Loading status history...
              </p>
            </div>
          ) : error ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4">
              <p className="text-sm font-semibold text-red-800">
                Unable to load status history
              </p>

              <p className="mt-1 text-sm text-red-700">{error}</p>

              <button
                type="button"
                onClick={() => setRetryCount((count) => count + 1)}
                className="mt-3 rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-100"
              >
                Try again
              </button>
            </div>
          ) : history.length === 0 ? (
            <div className="py-16 text-center">
              <p className="text-sm font-semibold text-slate-700">
                No status history found
              </p>

              <p className="mt-1 text-sm text-slate-500">
                Status changes will appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {history.map((entry) => (
                <article
                  key={entry.id}
                  className="rounded-xl border border-slate-200 bg-white p-4"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    {entry.fromStatus ? (
                      <span
                        className={`rounded-full border px-3 py-1 text-xs font-semibold ${statusClasses(entry.fromStatus)}`}
                      >
                        {statusLabel(entry.fromStatus)}
                      </span>
                    ) : (
                      <span className="text-xs font-medium text-slate-500">
                        Initial record
                      </span>
                    )}

                    <span className="text-slate-400">→</span>

                    <span
                      className={`rounded-full border px-3 py-1 text-xs font-semibold ${statusClasses(entry.toStatus)}`}
                    >
                      {statusLabel(entry.toStatus)}
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-800">
                      {entry.changedByName}
                    </p>

                    <p className="text-xs text-slate-400">
                      {formatDateTime(entry.createdAt)}
                    </p>
                  </div>

                  {entry.notes && (
                    <div className="mt-3 rounded-lg border border-slate-100 bg-slate-50 p-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Notes
                      </p>

                      <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-700">
                        {entry.notes}
                      </p>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end border-t border-slate-100 p-5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            Close
          </button>
        </div>
      </section>
    </div>
  );
}
