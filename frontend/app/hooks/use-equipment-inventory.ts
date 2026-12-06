'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';
import { fetchEquipment } from '@/services/equipmentService';
import type { EquipmentInventory, EquipmentStatus } from '@/types/equipment';

export function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message || fallback;
  return error instanceof Error && error.message ? error.message : fallback;
}

function getInventoryLoadError(error: unknown): string {
  if (error instanceof ApiError && error.status === 404) {
    return 'Equipment could not be loaded. Try again.';
  }
  return getErrorMessage(error, 'Equipment could not be loaded. Try again.');
}

interface InventoryFilters {
  status?: EquipmentStatus;
  type?: string;
}

/** Loads the equipment inventory for the active server-side filters. */
export function useEquipmentInventory({ status, type }: InventoryFilters) {
  const [inventory, setInventory] = useState<EquipmentInventory>({
    items: [],
    summary: [],
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const result = await fetchEquipment({ status, type });
        if (cancelled) return;
        setInventory(result);
        setLoadError(null);
      } catch (error) {
        if (cancelled) return;
        setInventory({ items: [], summary: [] });
        setLoadError(getInventoryLoadError(error));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [status, type, refreshKey]);

  /** Shows the spinner and reloads the inventory. */
  const reload = useCallback(() => {
    setLoading(true);
    setRefreshKey((current) => current + 1);
  }, []);

  return { inventory, loading, setLoading, loadError, reload };
}
