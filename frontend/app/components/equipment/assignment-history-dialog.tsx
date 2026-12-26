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
import { ApiError } from '@/lib/api';
import { cx } from '@/lib/cx';
import { formatDate, formatDateTime } from '@/lib/format';
import { EQUIPMENT_STATUS_TONE } from '@/lib/tones';
import { fetchEquipmentAssignmentHistory } from '@/services/equipmentService';
import type { EquipmentAssignment } from '@/types/equipment';

type AssignmentHistoryDialogProps = {
  equipmentId: string;
  equipmentName: string;
  onClose: () => void;
};

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error
    ? error.message
    : 'Unable to load assignment history.';
}

export default function AssignmentHistoryDialog({
  equipmentId,
  equipmentName,
  onClose,
}: AssignmentHistoryDialogProps) {
  const [assignments, setAssignments] = useState<EquipmentAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;

    const loadHistory = async () => {
      setLoading(true);
      setError(null);
      try {
        const result = await fetchEquipmentAssignmentHistory(equipmentId);
        if (!cancelled) setAssignments(result);
      } catch (loadError) {
        if (!cancelled) setError(errorMessage(loadError));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadHistory();
    return () => {
      cancelled = true;
    };
  }, [equipmentId]);

  return (
    <Dialog
      closeOnScrim
      open
      onClose={onClose}
      title="Assignment History"
      titleId="equipment-history-dialog-title"
      description={equipmentName}
      size="lg"
      footer={
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      {loading ? (
        <SkeletonRows label="Loading assignment history…" rows={4} />
      ) : error ? (
        <Message tone="error">{error}</Message>
      ) : assignments.length === 0 ? (
        <EmptyState
          title="No Assignment History Yet"
          description="Assignments for this equipment will appear here."
        />
      ) : (
        <div className="max-h-[60vh] overflow-auto rounded-card border border-outline">
          <table className={cx(tableClasses.table, 'min-w-[620px]')}>
            <thead className="sticky top-0 bg-surface">
              <tr className={tableClasses.headRow}>
                <th scope="col" className={tableClasses.th}>
                  Project
                </th>
                <th scope="col" className={tableClasses.th}>
                  Checked Out By
                </th>
                <th scope="col" className={tableClasses.th}>
                  Checkout Date
                </th>
                <th scope="col" className={tableClasses.th}>
                  Expected Return
                </th>
                <th scope="col" className={tableClasses.th}>
                  Returned
                </th>
              </tr>
            </thead>
            <tbody>
              {assignments.map((assignment) => (
                <tr key={assignment.id} className={tableClasses.row}>
                  <td className={cx(tableClasses.td, 'font-medium text-ink')}>
                    {assignment.projectName}
                  </td>
                  <td className={tableClasses.td}>
                    {assignment.checkedOutByName}
                  </td>
                  <td className={cx(tableClasses.td, 'whitespace-nowrap font-mono')}>
                    {formatDate(assignment.checkoutDate)}
                  </td>
                  <td className={cx(tableClasses.td, 'whitespace-nowrap font-mono')}>
                    {formatDate(assignment.expectedReturnDate)}
                  </td>
                  <td className={cx(tableClasses.td, 'whitespace-nowrap')}>
                    {assignment.returnedAt ? (
                      <span>
                        <span className="font-mono">
                          {formatDateTime(assignment.returnedAt)}
                        </span>
                        {assignment.returnedByName ? (
                          <span className="block text-xs text-muted">
                            by {assignment.returnedByName}
                          </span>
                        ) : null}
                      </span>
                    ) : (
                      <Badge tone={EQUIPMENT_STATUS_TONE.IN_USE}>Current</Badge>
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
