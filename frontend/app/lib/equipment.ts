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

export function statusClasses(status: EquipmentStatus): string {
  if (status === 'AVAILABLE') {
    return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  }
  if (status === 'IN_USE') {
    return 'border-blue-200 bg-blue-50 text-blue-700';
  }
  if (status === 'DECOMMISSIONED') {
    return 'border-slate-300 bg-slate-100 text-slate-600';
  }
  return 'border-violet-200 bg-violet-50 text-violet-700';
}

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/** `2026-12-03` (or an ISO timestamp) → `03 Dec 2026`; blank → `—`. */
export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  const month = Number(match[2]);
  if (month < 1 || month > 12) return value;
  return `${match[3]} ${MONTHS[month - 1]} ${match[1]}`;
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
