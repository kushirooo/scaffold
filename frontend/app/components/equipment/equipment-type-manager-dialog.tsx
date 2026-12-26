'use client';

import type { FormEvent } from 'react';
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  FieldHint,
  Input,
  Label,
  Message,
  SkeletonRows,
} from '@/components/ui';
import type { EquipmentType } from '@/types/equipment';

interface EquipmentTypeManagerDialogProps {
  types: EquipmentType[];
  loading: boolean;
  creating: boolean;
  deletingTypeId: string | null;
  error: string | null;
  successMessage: string | null;
  newTypeName: string;
  onNewTypeNameChange: (value: string) => void;
  onClose: () => void;
  onCreate: (event: FormEvent<HTMLFormElement>) => void;
  onDelete: (equipmentType: EquipmentType) => void;
}

export default function EquipmentTypeManagerDialog({
  types,
  loading,
  creating,
  deletingTypeId,
  error,
  successMessage,
  newTypeName,
  onNewTypeNameChange,
  onClose,
  onCreate,
  onDelete,
}: EquipmentTypeManagerDialogProps) {
  const busy = creating || deletingTypeId !== null;
  const close = () => {
    if (!busy) onClose();
  };

  return (
    <Dialog
      closeOnScrim
      open
      onClose={close}
      title="Manage Equipment Types"
      titleId="equipment-types-title"
      description="Create and manage the available equipment categories."
      size="md"
      closeDisabled={busy}
      footer={
        <Button variant="secondary" disabled={busy} onClick={close}>
          Close
        </Button>
      }
    >
      <div className="space-y-4">
        {error && <Message tone="error">{error}</Message>}

        {successMessage && <Message tone="success">{successMessage}</Message>}

        <form onSubmit={onCreate}>
          <Label htmlFor="new-equipment-type" className="mb-2">
            New Equipment Type
          </Label>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Input
              id="new-equipment-type"
              type="text"
              required
              maxLength={100}
              value={newTypeName}
              onChange={(event) => onNewTypeNameChange(event.target.value)}
              placeholder="e.g. Safety Gear"
              disabled={creating}
              aria-describedby="new-equipment-type-hint"
            />

            <Button
              type="submit"
              loading={creating}
              disabled={!newTypeName.trim()}
            >
              {creating ? 'Adding…' : 'Add Type'}
            </Button>
          </div>

          <FieldHint id="new-equipment-type-hint">
            Type names must be unique, regardless of uppercase or lowercase
            letters.
          </FieldHint>
        </form>
      </div>

      <div className="mt-6 border-t border-divider pt-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-ink">Equipment Type List</h3>

          <span className="font-mono text-xs text-muted">
            {types.length} types
          </span>
        </div>

        {loading ? (
          <SkeletonRows label="Loading equipment types…" rows={3} />
        ) : types.length === 0 ? (
          <EmptyState
            title="No Equipment Types Yet"
            description="Add your first type above."
          />
        ) : (
          <ul className="max-h-72 divide-y divide-divider overflow-y-auto rounded-card border border-outline">
            {types.map((equipmentType) => (
              <li
                key={equipmentType.id}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-ink">
                    {equipmentType.name}
                  </p>

                  <p className="mt-0.5 text-xs text-muted">
                    {equipmentType.usageCount}{' '}
                    {equipmentType.usageCount === 1
                      ? 'equipment item'
                      : 'equipment items'}
                  </p>
                </div>

                {equipmentType.usageCount === 0 ? (
                  <Button
                    variant="danger-soft"
                    size="compact"
                    loading={deletingTypeId === equipmentType.id}
                    disabled={busy}
                    onClick={() => onDelete(equipmentType)}
                  >
                    {deletingTypeId === equipmentType.id
                      ? 'Deleting…'
                      : 'Delete'}
                  </Button>
                ) : (
                  <Badge tone="neutral" className="shrink-0">
                    In Use
                  </Badge>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  );
}
