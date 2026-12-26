'use client';

import { useEffect, useState } from 'react';
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  Message,
  SkeletonRows,
  tableClasses,
} from '@/components/ui';
import { cx } from '@/lib/cx';
import { statusLabel } from '@/lib/equipment';
import { formatDateTime } from '@/lib/format';
import { EQUIPMENT_STATUS_TONE } from '@/lib/tones';
import { fetchEquipmentStatusHistory } from '@/services/equipmentService';
import type { EquipmentStatusHistory } from '@/types/equipment';

interface StatusHistoryDialogProps {
  equipmentId: string;
  equipmentName: string;
  onClose: () => void;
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
    <Dialog
      closeOnScrim
      open
      onClose={onClose}
      title="Status Change History"
      titleId="status-history-title"
      description={equipmentName}
      size="lg"
      footer={
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      {loading ? (
        <SkeletonRows label="Loading status history…" rows={4} />
      ) : error ? (
        <Message
          tone="error"
          title="Unable to load status history"
          action={
            <Button
              variant="secondary"
              size="compact"
              onClick={() => setRetryCount((count) => count + 1)}
            >
              Try Again
            </Button>
          }
        >
          {error}
        </Message>
      ) : history.length === 0 ? (
        <EmptyState
          title="No Status History Found"
          description="Status changes will appear here."
        />
      ) : (
        <div className="max-h-[60vh] overflow-auto rounded-card border border-outline">
          <table className={cx(tableClasses.table, 'min-w-[680px]')}>
            <thead className="sticky top-0 bg-surface">
              <tr className={tableClasses.headRow}>
                <th scope="col" className={tableClasses.th}>
                  Changed At
                </th>
                <th scope="col" className={tableClasses.th}>
                  From
                </th>
                <th scope="col" className={tableClasses.th}>
                  To
                </th>
                <th scope="col" className={tableClasses.th}>
                  Changed By
                </th>
                <th scope="col" className={tableClasses.th}>
                  Notes
                </th>
              </tr>
            </thead>
            <tbody>
              {history.map((entry) => (
                <tr key={entry.id} className={tableClasses.row}>
                  <td className={cx(tableClasses.td, 'whitespace-nowrap font-mono')}>
                    {formatDateTime(entry.createdAt)}
                  </td>
                  <td className={tableClasses.td}>
                    {entry.fromStatus ? (
                      <Badge tone={EQUIPMENT_STATUS_TONE[entry.fromStatus]}>
                        {statusLabel(entry.fromStatus)}
                      </Badge>
                    ) : (
                      <span className="text-xs font-medium text-muted">
                        Initial record
                      </span>
                    )}
                  </td>
                  <td className={tableClasses.td}>
                    <Badge tone={EQUIPMENT_STATUS_TONE[entry.toStatus]}>
                      {statusLabel(entry.toStatus)}
                    </Badge>
                  </td>
                  <td className={cx(tableClasses.td, 'font-medium text-ink')}>
                    {entry.changedByName}
                  </td>
                  <td className={cx(tableClasses.td, 'max-w-64')}>
                    {entry.notes ? (
                      <p className="whitespace-pre-wrap break-words">
                        {entry.notes}
                      </p>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Dialog>
  );
}
