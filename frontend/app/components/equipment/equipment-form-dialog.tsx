'use client';

import { useState, type FormEvent } from 'react';
import {
  Button,
  Dialog,
  Field,
  Input,
  Message,
  Select,
  dialogClasses,
} from '@/components/ui';
import { TONE_TEXT } from '@/lib/tones';
import type {
  CreateEquipmentInput,
  Equipment,
  EquipmentType,
} from '@/types/equipment';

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

  // Select a type that was just created through "Add New Type…".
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

  const close = () => {
    if (!submitting) onClose();
  };
  const fixedFieldsLocked = equipment?.status === 'IN_USE';

  return (
    <Dialog
      closeOnScrim
      open
      onClose={close}
      title={equipment ? 'Edit Equipment' : 'New Equipment'}
      titleId="equipment-dialog-title"
      description={
        equipment
          ? 'Update the equipment name, type or storage location.'
          : 'Register an individual equipment item in the company inventory.'
      }
      size="md"
      closeDisabled={submitting}
    >
      <form className="space-y-4" onSubmit={(event) => void handleSubmit(event)}>
        {(error || validationError) && (
          <Message tone="error">{validationError ?? error}</Message>
        )}

        <Field
          label="Equipment Name"
          htmlFor="equipment-name"
          required
          hint={
            <span className="block text-right font-mono">{name.length}/150</span>
          }
        >
          <Input
            id="equipment-name"
            type="text"
            required
            maxLength={150}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Bosch GBH 2-28"
          />
        </Field>

        <Field
          label="Equipment Type"
          htmlFor="equipment-type"
          required
          hint="Select an existing type or choose Add New Type… to create one."
          hintId="equipment-type-hint"
        >
          <Select
            id="equipment-type"
            required
            value={type}
            aria-describedby="equipment-type-hint"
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

            <option value="__ADD_NEW_TYPE__">Add New Type…</option>
          </Select>
        </Field>

        <Field
          label="Storage Location"
          htmlFor="equipment-location"
          required
          hint={
            <span className="block text-right font-mono">
              {location.length}/150
            </span>
          }
        >
          <Input
            id="equipment-location"
            type="text"
            required
            maxLength={150}
            value={location}
            onChange={(event) => setLocation(event.target.value)}
            placeholder="e.g. Yard A or Store Room A"
          />
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Quantity" htmlFor="equipment-quantity" required>
            <Input
              id="equipment-quantity"
              type="number"
              min="1"
              max="100000"
              step="1"
              required
              disabled={submitting || fixedFieldsLocked}
              aria-describedby={
                fixedFieldsLocked ? 'equipment-locked-hint' : undefined
              }
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              placeholder="e.g. 5"
            />
          </Field>

          <Field
            label="Cost Per Item (RM)"
            htmlFor="equipment-unit-cost"
            required
          >
            <Input
              id="equipment-unit-cost"
              type="number"
              min="0"
              max="999999999999.99"
              step="0.01"
              required
              disabled={submitting || fixedFieldsLocked}
              aria-describedby={
                fixedFieldsLocked ? 'equipment-locked-hint' : undefined
              }
              value={unitCost}
              onChange={(event) => setUnitCost(event.target.value)}
              placeholder="e.g. 1250.00"
            />
          </Field>
        </div>

        {fixedFieldsLocked && (
          <p
            id="equipment-locked-hint"
            className={`text-xs ${TONE_TEXT.warning}`}
          >
            Quantity and unit cost cannot be changed while equipment is
            assigned.
          </p>
        )}

        <div className={dialogClasses.footer}>
          <Button variant="secondary" onClick={close} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting}>
            {submitting
              ? 'Saving…'
              : equipment
                ? 'Save Changes'
                : 'Create Equipment'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
