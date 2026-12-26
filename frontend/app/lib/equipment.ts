import type { Equipment, EquipmentStatus } from '@/types/equipment';

/**
 * Pure helpers for the US07 equipment UI. No React and no runtime imports so
 * `lib/equipment.test.mjs` can run them directly with `node --test`.
 */

export const STATUS_OPTIONS: { value: EquipmentStatus; label: string }[] = [
  { value: 'AVAILABLE', label: 'Available' },
  { value: 'IN_USE', label: 'In Use' },
  { value: 'MAINTENANCE', label: 'Maintenance' },
  { value: 'DECOMMISSIONED', label: 'Decommissioned' },
];

export function statusLabel(status: EquipmentStatus): string {
  return (
    STATUS_OPTIONS.find((option) => option.value === status)?.label ?? status
  );
}

/** `1` → `1 unit`, otherwise `n units`. */
export function formatUnits(count: number): string {
  return `${count} ${count === 1 ? 'unit' : 'units'}`;
}

/**
 * Equipment checked out to another manager's project may not be edited or
 * have its status changed. Everything else is open to the signed-in manager.
 */
export function canChangeEquipment(
  item: Pick<Equipment, 'status' | 'currentAssignment'>,
  userId: string | null | undefined,
): boolean {
  if (item.status !== 'IN_USE') return true;
  return item.currentAssignment?.projectOwnerId === userId;
}

const MYR_FORMATTER = new Intl.NumberFormat('en-MY', {
  style: 'currency',
  currency: 'MYR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** `1850000` → `RM 1,850,000.00` (plain space, never a non-breaking one). */
export function formatMyr(amount: number): string {
  const safe = Number.isFinite(Number(amount)) ? Number(amount) : 0;
  return MYR_FORMATTER.format(safe).replace(/\u00a0/g, ' ');
}
