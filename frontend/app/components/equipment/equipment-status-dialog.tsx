'use client';

import { useState, type FormEvent } from 'react';
import {
  Badge,
  Button,
  Dialog,
  Field,
  Message,
  Textarea,
  dialogClasses,
} from '@/components/ui';
import { cx } from '@/lib/cx';
import { statusLabel } from '@/lib/equipment';
import { EQUIPMENT_STATUS_TONE } from '@/lib/tones';
import type { Equipment, EquipmentStatus } from '@/types/equipment';

export type EquipmentStatusTarget = Exclude<EquipmentStatus, 'IN_USE'>;

interface EquipmentStatusDialogProps {
  equipment: Equipment;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: (status: EquipmentStatusTarget, notes?: string) => Promise<void>;
}

const STATUS_DETAILS: Record<
  EquipmentStatusTarget,
  { label: string; description: string }
> = {
  AVAILABLE: {
    label: 'Available',
    description: 'The equipment is ready to be assigned to another project.',
  },
  MAINTENANCE: {
    label: 'Maintenance',
    description:
      'The equipment needs repair or servicing and cannot be assigned.',
  },
  DECOMMISSIONED: {
    label: 'Decommissioned',
    description:
      'The equipment is retired from active inventory. Its record and assignment history are preserved.',
  },
};

function getAllowedTargets(status: EquipmentStatus): EquipmentStatusTarget[] {
  if (status === 'IN_USE') {
    return ['AVAILABLE', 'MAINTENANCE', 'DECOMMISSIONED'];
  }

  if (status === 'AVAILABLE') {
    return ['MAINTENANCE', 'DECOMMISSIONED'];
  }

  if (status === 'MAINTENANCE') {
    return ['AVAILABLE', 'DECOMMISSIONED'];
  }

  // Decommissioned equipment can only be restored to Available.
  return ['AVAILABLE'];
}

export default function EquipmentStatusDialog({
  equipment,
  submitting,
  error,
  onClose,
  onConfirm,
}: EquipmentStatusDialogProps) {
  const allowedTargets = getAllowedTargets(equipment.status);
  const [selectedStatus, setSelectedStatus] = useState<EquipmentStatusTarget>(
    equipment.status === 'AVAILABLE' ? 'MAINTENANCE' : 'AVAILABLE',
  );

  const [maintenanceNotes, setMaintenanceNotes] = useState(
    equipment.maintenanceNotes ?? '',
  );

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (submitting || !allowedTargets.includes(selectedStatus)) return;

    await onConfirm(
      selectedStatus,
      selectedStatus === 'MAINTENANCE' ? maintenanceNotes.trim() : undefined,
    );
  };
  const isReturning = equipment.status === 'IN_USE';

  const confirmLabel = submitting
    ? 'Updating…'
    : selectedStatus === 'DECOMMISSIONED'
      ? 'Decommission Equipment'
      : selectedStatus === 'MAINTENANCE'
        ? 'Mark Maintenance'
        : isReturning
          ? 'Confirm Return'
          : 'Set Available';

  const close = () => {
    if (!submitting) onClose();
  };

  return (
    <Dialog
      closeOnScrim
      open
      onClose={close}
      title={isReturning ? 'Return Equipment' : 'Change Equipment Status'}
      titleId="equipment-status-dialog-title"
      description={equipment.name}
      size="md"
      closeDisabled={submitting}
    >
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium uppercase tracking-caps text-muted">
          Current Status
        </span>

        <Badge tone={EQUIPMENT_STATUS_TONE[equipment.status]}>
          {statusLabel(equipment.status)}
        </Badge>

        {equipment.currentAssignment && (
          <span className="w-full text-xs text-body sm:w-auto">
            Assigned to {equipment.currentAssignment.projectName}
          </span>
        )}
      </div>

      <form className="space-y-4" onSubmit={(event) => void handleSubmit(event)}>
        {error && <Message tone="error">{error}</Message>}

        <fieldset disabled={submitting}>
          <legend className="mb-3 text-sm font-semibold text-ink">
            {isReturning
              ? 'Choose the equipment’s new status'
              : 'Select the new status'}
          </legend>

          <div className="space-y-3">
            {allowedTargets.map((target) => {
              const selected = selectedStatus === target;
              const details = STATUS_DETAILS[target];

              return (
                <label
                  key={target}
                  className={cx(
                    'flex cursor-pointer items-start gap-3 rounded-card border p-4 transition-colors',
                    selected
                      ? 'border-brand-navy bg-brand-navy/5'
                      : 'border-outline bg-surface hover:border-brand-navy/40',
                    submitting && 'cursor-not-allowed opacity-70',
                  )}
                >
                  <input
                    type="radio"
                    name="equipment-status"
                    value={target}
                    checked={selected}
                    onChange={() => setSelectedStatus(target)}
                    className="mt-1 size-4 accent-brand-navy"
                  />

                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <Badge tone={EQUIPMENT_STATUS_TONE[target]}>
                        {details.label}
                      </Badge>

                      {target === 'AVAILABLE' && (
                        <span className="text-xs font-medium text-muted">
                          Ready for use
                        </span>
                      )}

                      {target === 'DECOMMISSIONED' && (
                        <span className="text-xs font-medium text-muted">
                          Retire equipment
                        </span>
                      )}
                    </span>

                    <span className="mt-2 block text-sm text-body">
                      {details.description}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {selectedStatus === 'MAINTENANCE' && (
          <Field
            label="Maintenance Notes"
            htmlFor="maintenance-notes"
            hint={
              <span className="block text-right font-mono">
                {maintenanceNotes.length}/2000 characters
              </span>
            }
          >
            <Textarea
              id="maintenance-notes"
              value={maintenanceNotes}
              onChange={(event) => setMaintenanceNotes(event.target.value)}
              disabled={submitting}
              maxLength={2000}
              rows={4}
              placeholder="Describe the issue, required repairs, or maintenance work…"
            />
          </Field>
        )}

        {selectedStatus === 'DECOMMISSIONED' && (
          <Message tone="info">
            Decommissioning removes this equipment from active inventory without
            deleting its record or assignment history. Any open assignment will
            be closed.
          </Message>
        )}

        {isReturning && selectedStatus !== 'DECOMMISSIONED' && (
          <Message tone="warning">
            Confirming this action closes the current equipment assignment. This
            return will be recorded with your name and the current time.
          </Message>
        )}

        <div className={dialogClasses.footer}>
          <Button variant="secondary" disabled={submitting} onClick={close}>
            Cancel
          </Button>

          <Button
            type="submit"
            loading={submitting}
            disabled={!allowedTargets.includes(selectedStatus)}
          >
            {confirmLabel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
