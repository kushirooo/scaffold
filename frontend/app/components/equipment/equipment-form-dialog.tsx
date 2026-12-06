'use client';

import { useRef, useState, type FormEvent } from 'react';
import { Icon } from '@/components/equipment/equipment-icons';
import { useModalA11y } from '@/hooks/use-modal-a11y';
import type {
  CreateEquipmentInput,
  Equipment,
  EquipmentType,
} from '@/types/equipment';

const INPUT_CLASS =
  'h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/10';
const LABEL_CLASS =
  'mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600';

export default function EquipmentFormDialog({
  equipment,
  equipmentTypes,
  equipmentTypesLoading,
  createdType,
  submitting,
  error,
  onClose,
  onSave,
  onManageTypes,
}: {
  equipment: Equipment | null;
  equipmentTypes: EquipmentType[];
  equipmentTypesLoading: boolean;
  /** Set when a type was just created from the type manager; it gets selected. */
  createdType: { name: string } | null;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (input: CreateEquipmentInput) => Promise<void>;
  onManageTypes: () => void;
}) {
  const [name, setName] = useState(equipment?.name ?? '');
  const [type, setType] = useState(equipment?.type ?? '');
  const [location, setLocation] = useState(equipment?.location ?? '');
  const [quantity, setQuantity] = useState(String(equipment?.quantity ?? 1));
  const [unitCost, setUnitCost] = useState(String(equipment?.unitCost ?? 0));
  const [validationError, setValidationError] = useState<string | null>(null);
  const [seenCreatedType, setSeenCreatedType] = useState(createdType);
  const dialogRef = useRef<HTMLElement>(null);

  useModalA11y(true, dialogRef, () => {
    if (!submitting) onClose();
  });

  // Select a type that was just created through "+ Add new type".
  if (createdType !== seenCreatedType) {
    setSeenCreatedType(createdType);
    if (createdType) setType(createdType.name);
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setValidationError(null);

    const input: CreateEquipmentInput = {
      name: name.trim(),
      type: type.trim(),
      location: location.trim(),
      quantity: Number(quantity),
      unitCost: Number(unitCost),
    };

    if (!input.name || !input.type || !input.location) {
      setValidationError('Complete all required fields before saving.');
      return;
    }

    if (
      !Number.isInteger(input.quantity) ||
      input.quantity < 1 ||
      input.quantity > 100000
    ) {
      setValidationError('Quantity must be between 1 and 100,000.');
      return;
    }

    if (
      !/^\d+(\.\d{1,2})?$/.test(unitCost.trim()) ||
      !Number.isFinite(input.unitCost) ||
      input.unitCost < 0 ||
      input.unitCost > 999999999999.99
    ) {
      setValidationError(
        'Enter a valid non-negative cost with up to 2 decimal places.',
      );
      return;
    }

    await onSave(input);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose();
      }}
    >
      <section
        ref={dialogRef}
        tabIndex={-1}
        aria-labelledby="equipment-dialog-title"
        aria-modal="true"
        className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl sm:p-8"
        role="dialog"
      >
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <h2
              id="equipment-dialog-title"
              className="text-xl font-semibold text-slate-900"
            >
              {equipment ? 'Edit Equipment' : 'Add Equipment'}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {equipment
                ? 'Update the equipment name, type or storage location.'
                : 'Register an individual equipment item in the company inventory.'}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close equipment form"
            disabled={submitting}
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
          >
            <Icon name="close" className="h-5 w-5" />
          </button>
        </div>

        {(error || validationError) && (
          <div
            className="mb-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
            role="alert"
          >
            {validationError ?? error}
          </div>
        )}

        <form
          className="space-y-5"
          onSubmit={(event) => void handleSubmit(event)}
        >
          <div>
            <label className={LABEL_CLASS} htmlFor="equipment-name">
              Equipment Name <span className="text-red-600">*</span>
            </label>
            <input
              id="equipment-name"
              className={INPUT_CLASS}
              type="text"
              required
              maxLength={150}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Bosch GBH 2-28"
            />
            <p className="mt-1 text-right text-xs text-slate-400">
              {name.length}/150
            </p>
          </div>

          <div>
            <label className={LABEL_CLASS} htmlFor="equipment-type">
              Equipment Type <span className="text-red-600">*</span>
            </label>

            <select
              id="equipment-type"
              className={INPUT_CLASS}
              required
              value={type}
              disabled={equipmentTypesLoading || submitting}
              onChange={(event) => {
                const selectedValue = event.target.value;

                if (selectedValue === '__ADD_NEW_TYPE__') {
                  onManageTypes();
                  return;
                }

                setType(selectedValue);
              }}
            >
              <option value="" disabled>
                {equipmentTypesLoading
                  ? 'Loading equipment types…'
                  : 'Select equipment type'}
              </option>

              {equipmentTypes.map((equipmentType) => (
                <option key={equipmentType.id} value={equipmentType.name}>
                  {equipmentType.name}
                </option>
              ))}

              <option value="__ADD_NEW_TYPE__">+ Add new type</option>
            </select>

            <p className="mt-1 text-xs text-slate-500">
              Select an existing type or choose Add new type to create one.
            </p>
          </div>

          <div>
            <label className={LABEL_CLASS} htmlFor="equipment-location">
              Storage Location <span className="text-red-600">*</span>
            </label>
            <input
              id="equipment-location"
              className={INPUT_CLASS}
              type="text"
              required
              maxLength={150}
              value={location}
              onChange={(event) => setLocation(event.target.value)}
              placeholder="e.g. Yard A or Store Room A"
            />
            <p className="mt-1 text-right text-xs text-slate-400">
              {location.length}/150
            </p>
          </div>

          {/* Quantity and Unit Cost */}
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            {/* Quantity */}
            <div>
              <label className={LABEL_CLASS} htmlFor="equipment-quantity">
                Quantity <span className="text-red-600">*</span>
              </label>

              <input
                id="equipment-quantity"
                className={INPUT_CLASS}
                type="number"
                min="1"
                max="100000"
                step="1"
                required
                disabled={submitting || equipment?.status === 'IN_USE'}
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
                placeholder="e.g. 5"
              />
            </div>

            {/* Cost Per Item */}
            <div>
              <label className={LABEL_CLASS} htmlFor="equipment-unit-cost">
                Cost Per Item (RM) <span className="text-red-600">*</span>
              </label>

              <input
                id="equipment-unit-cost"
                className={INPUT_CLASS}
                type="number"
                min="0"
                max="999999999999.99"
                step="0.01"
                required
                disabled={submitting || equipment?.status === 'IN_USE'}
                value={unitCost}
                onChange={(event) => setUnitCost(event.target.value)}
                placeholder="e.g. 1250.00"
              />
            </div>
          </div>

          {equipment?.status === 'IN_USE' && (
            <p className="text-xs text-amber-600">
              Quantity and unit cost cannot be changed while equipment is
              assigned.
            </p>
          )}

          <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-brand-navy px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-navy-raised disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting
                ? 'Saving…'
                : equipment
                  ? 'Save Changes'
                  : 'Add Equipment'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
