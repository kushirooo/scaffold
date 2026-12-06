'use client';

import { useCallback, useState, type FormEvent } from 'react';
import { ApiError } from '@/lib/api';
import {
  createEquipmentType,
  deleteEquipmentType,
  fetchEquipmentTypes,
} from '@/services/equipmentService';
import type { EquipmentType } from '@/types/equipment';
import { getErrorMessage } from '@/hooks/use-equipment-inventory';

const byName = (a: EquipmentType, b: EquipmentType) =>
  a.name.localeCompare(b.name);

/** Equipment type catalogue plus the create/delete flow of the type manager. */
export function useEquipmentTypes(
  onTypeCreated?: (type: EquipmentType) => void,
) {
  const [equipmentTypes, setEquipmentTypes] = useState<EquipmentType[]>([]);
  const [equipmentTypesLoading, setEquipmentTypesLoading] = useState(false);
  const [typeManagerOpen, setTypeManagerOpen] = useState(false);
  const [typeManagerError, setTypeManagerError] = useState<string | null>(null);
  const [typeManagerSuccess, setTypeManagerSuccess] = useState<string | null>(
    null,
  );
  const [newTypeName, setNewTypeName] = useState('');
  const [creatingType, setCreatingType] = useState(false);
  const [deletingTypeId, setDeletingTypeId] = useState<string | null>(null);

  const loadEquipmentTypes = useCallback(async () => {
    setEquipmentTypesLoading(true);
    setTypeManagerError(null);
    try {
      const result = await fetchEquipmentTypes();
      setEquipmentTypes([...result].sort(byName));
    } catch (error) {
      setTypeManagerError(
        getErrorMessage(error, 'Unable to load equipment types.'),
      );
    } finally {
      setEquipmentTypesLoading(false);
    }
  }, []);

  const openTypeManager = () => {
    setTypeManagerOpen(true);
    setTypeManagerError(null);
    setTypeManagerSuccess(null);
    void loadEquipmentTypes();
  };

  const closeTypeManager = () => setTypeManagerOpen(false);

  const handleCreateType = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = newTypeName.trim();

    if (!name) {
      setTypeManagerError('Enter an equipment type name.');
      return;
    }

    const duplicate = equipmentTypes.some(
      (item) => item.name.trim().toLowerCase() === name.toLowerCase(),
    );
    if (duplicate) {
      setTypeManagerError('This equipment type already exists.');
      return;
    }

    setCreatingType(true);
    setTypeManagerError(null);
    setTypeManagerSuccess(null);

    try {
      const result = await createEquipmentType({ name });
      setEquipmentTypes((current) => [...current, result.data].sort(byName));
      setNewTypeName('');
      setTypeManagerSuccess(result.message);
      onTypeCreated?.(result.data);
    } catch (error) {
      setTypeManagerError(
        error instanceof ApiError && error.status === 409
          ? 'An equipment type with this name already exists.'
          : getErrorMessage(error, 'Unable to create equipment type.'),
      );
    } finally {
      setCreatingType(false);
    }
  };

  const handleDeleteType = async (equipmentType: EquipmentType) => {
    if (equipmentType.usageCount > 0 || deletingTypeId !== null) return;

    setDeletingTypeId(equipmentType.id);
    setTypeManagerError(null);
    setTypeManagerSuccess(null);

    try {
      const result = await deleteEquipmentType(equipmentType.id);
      setEquipmentTypes((current) =>
        current.filter((item) => item.id !== equipmentType.id),
      );
      setTypeManagerSuccess(result.message);
    } catch (error) {
      setTypeManagerError(
        error instanceof ApiError && error.status === 409
          ? 'This equipment type is already being used and cannot be deleted.'
          : getErrorMessage(error, 'Unable to delete equipment type.'),
      );
      // Refresh the catalogue in case its usage count changed.
      void loadEquipmentTypes();
    } finally {
      setDeletingTypeId(null);
    }
  };

  return {
    equipmentTypes,
    equipmentTypesLoading,
    loadEquipmentTypes,
    typeManagerOpen,
    typeManagerError,
    typeManagerSuccess,
    newTypeName,
    setNewTypeName,
    creatingType,
    deletingTypeId,
    openTypeManager,
    closeTypeManager,
    handleCreateType,
    handleDeleteType,
  };
}
