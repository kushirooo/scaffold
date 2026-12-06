import {
  isEquipmentOverdue,
  isValidEquipmentStatusTransition,
  summarizeEquipment,
} from './equipment.rules.js';

describe('equipment rules', () => {
  it('allows the supported status transitions and only restores decommissioned items to available', () => {
    expect(isValidEquipmentStatusTransition('AVAILABLE', 'MAINTENANCE')).toBe(
      true,
    );
    expect(
      isValidEquipmentStatusTransition('AVAILABLE', 'DECOMMISSIONED'),
    ).toBe(true);
    expect(isValidEquipmentStatusTransition('IN_USE', 'AVAILABLE')).toBe(true);
    expect(isValidEquipmentStatusTransition('IN_USE', 'MAINTENANCE')).toBe(
      true,
    );
    expect(isValidEquipmentStatusTransition('MAINTENANCE', 'AVAILABLE')).toBe(
      true,
    );
    expect(
      isValidEquipmentStatusTransition('DECOMMISSIONED', 'AVAILABLE'),
    ).toBe(true);
    expect(
      isValidEquipmentStatusTransition('DECOMMISSIONED', 'MAINTENANCE'),
    ).toBe(false);
    expect(isValidEquipmentStatusTransition('AVAILABLE', 'IN_USE')).toBe(false);
    expect(isValidEquipmentStatusTransition('MAINTENANCE', 'IN_USE')).toBe(
      false,
    );
  });

  it('marks overdue only when an in-use item is past its expected return date', () => {
    expect(isEquipmentOverdue('IN_USE', '2026-12-03', '2026-12-04')).toBe(true);
    expect(isEquipmentOverdue('IN_USE', '2026-12-04', '2026-12-04')).toBe(
      false,
    );
    expect(isEquipmentOverdue('AVAILABLE', '2026-12-03', '2026-12-04')).toBe(
      false,
    );
    expect(
      isEquipmentOverdue('DECOMMISSIONED', '2026-12-03', '2026-12-04'),
    ).toBe(false);
    expect(isEquipmentOverdue('IN_USE', null, '2026-12-04')).toBe(false);
  });

  it('summarizes unit quantities by type and status, including decommissioned stock', () => {
    expect(
      summarizeEquipment([
        { type: 'Drill', status: 'AVAILABLE', quantity: 3 },
        { type: 'Drill', status: 'IN_USE', quantity: 2 },
        { type: 'Drill', status: 'DECOMMISSIONED', quantity: 1 },
        { type: 'Saw', status: 'MAINTENANCE', quantity: 4 },
      ]),
    ).toEqual([
      {
        type: 'Drill',
        items: 3,
        total: 6,
        available: 3,
        inUse: 2,
        maintenance: 0,
        decommissioned: 1,
      },
      {
        type: 'Saw',
        items: 1,
        total: 4,
        available: 0,
        inUse: 0,
        maintenance: 4,
        decommissioned: 0,
      },
    ]);
  });
});
