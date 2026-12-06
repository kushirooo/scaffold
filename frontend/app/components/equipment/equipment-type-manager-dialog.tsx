'use client';

import { useRef, type FormEvent } from 'react';
import { Icon } from '@/components/equipment/equipment-icons';
import { useModalA11y } from '@/hooks/use-modal-a11y';
import type { EquipmentType } from '@/types/equipment';

const INPUT_CLASS =
  'h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/10';
const LABEL_CLASS =
  'mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600';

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
  const dialogRef = useRef<HTMLElement>(null);

  useModalA11y(true, dialogRef, () => {
    if (!creating && !deletingTypeId) onClose();
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (
          event.target === event.currentTarget &&
          !creating &&
          !deletingTypeId
        ) {
          onClose();
        }
      }}
    >
      <section
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="equipment-types-title"
        className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl sm:p-8"
      >
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <h2
              id="equipment-types-title"
              className="text-xl font-semibold text-slate-900"
            >
              Manage Equipment Types
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Create and manage the available equipment categories.
            </p>
          </div>

          <button
            type="button"
            aria-label="Close equipment types"
            disabled={creating || deletingTypeId !== null}
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
          >
            <Icon name="close" className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div
            className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
            role="alert"
          >
            {error}
          </div>
        )}

        {successMessage && (
          <div
            className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"
            role="status"
          >
            {successMessage}
          </div>
        )}

        <form onSubmit={onCreate} className="mb-6">
          <label htmlFor="new-equipment-type" className={LABEL_CLASS}>
            New Equipment Type
          </label>

          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="new-equipment-type"
              type="text"
              required
              maxLength={100}
              value={newTypeName}
              onChange={(event) => onNewTypeNameChange(event.target.value)}
              placeholder="e.g. Safety Gear"
              disabled={creating}
              className={INPUT_CLASS}
            />

            <button
              type="submit"
              disabled={creating || !newTypeName.trim()}
              className="shrink-0 rounded-lg bg-brand-navy px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-navy-raised disabled:cursor-not-allowed disabled:opacity-60"
            >
              {creating ? 'Adding…' : 'Add Type'}
            </button>
          </div>

          <p className="mt-2 text-xs text-slate-500">
            Type names must be unique, regardless of uppercase or lowercase
            letters.
          </p>
        </form>

        <div className="border-t border-slate-100 pt-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Equipment Type List
            </h3>

            <span className="text-xs text-slate-500">{types.length} types</span>
          </div>

          {loading ? (
            <p className="py-8 text-center text-sm text-slate-500">
              Loading equipment types…
            </p>
          ) : types.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              No equipment types found. Add your first type above.
            </p>
          ) : (
            <div className="max-h-72 space-y-2 overflow-y-auto">
              {types.map((equipmentType) => (
                <div
                  key={equipmentType.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-800">
                      {equipmentType.name}
                    </p>

                    <p className="mt-1 text-xs text-slate-500">
                      {equipmentType.usageCount}{' '}
                      {equipmentType.usageCount === 1
                        ? 'equipment item'
                        : 'equipment items'}
                    </p>
                  </div>

                  {equipmentType.usageCount === 0 ? (
                    <button
                      type="button"
                      disabled={deletingTypeId !== null || creating}
                      onClick={() => onDelete(equipmentType)}
                      className="shrink-0 rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {deletingTypeId === equipmentType.id
                        ? 'Deleting…'
                        : 'Delete'}
                    </button>
                  ) : (
                    <span className="shrink-0 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-500">
                      In Use
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="mt-6 flex justify-end border-t border-slate-100 pt-5">
          <button
            type="button"
            disabled={creating || deletingTypeId !== null}
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            Close
          </button>
        </div>
      </section>
    </div>
  );
}
