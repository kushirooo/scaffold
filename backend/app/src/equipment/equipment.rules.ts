import type {
  ApiEquipmentStatus,
  EquipmentSummaryRow,
} from './equipment.types.js';

const ALLOWED_STATUS_TRANSITIONS: Record<
  ApiEquipmentStatus,
  readonly ApiEquipmentStatus[]
> = {
  AVAILABLE: ['MAINTENANCE', 'DECOMMISSIONED'],
  IN_USE: ['AVAILABLE', 'MAINTENANCE', 'DECOMMISSIONED'],
  MAINTENANCE: ['AVAILABLE', 'DECOMMISSIONED'],
  DECOMMISSIONED: ['AVAILABLE'],
};

export function isValidEquipmentStatusTransition(
  current: ApiEquipmentStatus,
  requested: ApiEquipmentStatus,
): boolean {
  return ALLOWED_STATUS_TRANSITIONS[current].includes(requested);
}

export function isEquipmentOverdue(
  status: ApiEquipmentStatus,
  expectedReturnDate: string | null,
  today: string,
): boolean {
  return (
    status === 'IN_USE' &&
    expectedReturnDate !== null &&
    expectedReturnDate < today
  );
}

export function summarizeEquipment(
  records: ReadonlyArray<{
    type: string;
    status: ApiEquipmentStatus;
    quantity: number;
  }>,
): EquipmentSummaryRow[] {
  const summaries = new Map<string, EquipmentSummaryRow>();

  for (const record of records) {
    let summary = summaries.get(record.type);
    if (!summary) {
      summary = {
        type: record.type,
        items: 0,
        total: 0,
        available: 0,
        inUse: 0,
        maintenance: 0,
        decommissioned: 0,
      };
      summaries.set(record.type, summary);
    }

    summary.items += 1;
    summary.total += record.quantity;
    switch (record.status) {
      case 'AVAILABLE':
        summary.available += record.quantity;
        break;
      case 'IN_USE':
        summary.inUse += record.quantity;
        break;
      case 'MAINTENANCE':
        summary.maintenance += record.quantity;
        break;
      case 'DECOMMISSIONED':
        summary.decommissioned += record.quantity;
        break;
    }
  }

  return [...summaries.values()].sort((left, right) =>
    left.type.localeCompare(right.type),
  );
}
