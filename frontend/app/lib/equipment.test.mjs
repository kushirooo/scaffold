import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  canChangeEquipment,
  formatDate,
  formatMyr,
  formatUnits,
  statusClasses,
  statusLabel,
} from './equipment.ts';

test('statusLabel maps every status to its display label', () => {
  assert.equal(statusLabel('AVAILABLE'), 'Available');
  assert.equal(statusLabel('IN_USE'), 'In Use');
  assert.equal(statusLabel('MAINTENANCE'), 'Maintenance');
  assert.equal(statusLabel('DECOMMISSIONED'), 'Decommissioned');
});

test('statusClasses gives each status a distinct colour family', () => {
  assert.match(statusClasses('AVAILABLE'), /emerald/);
  assert.match(statusClasses('IN_USE'), /blue/);
  assert.match(statusClasses('MAINTENANCE'), /violet/);
  assert.match(statusClasses('DECOMMISSIONED'), /slate/);
});

test('formatDate renders dd Mon yyyy and tolerates blanks', () => {
  assert.equal(formatDate('2026-12-03'), '03 Dec 2026');
  assert.equal(formatDate('2026-09-01T10:00:00.000Z'), '01 Sep 2026');
  assert.equal(formatDate(null), '—');
  assert.equal(formatDate(undefined), '—');
  assert.equal(formatDate(''), '—');
  assert.equal(formatDate('not-a-date'), 'not-a-date');
});

test('formatUnits pluralises', () => {
  assert.equal(formatUnits(1), '1 unit');
  assert.equal(formatUnits(0), '0 units');
  assert.equal(formatUnits(4), '4 units');
});

test('canChangeEquipment blocks only IN_USE items on another PM project', () => {
  const inUse = (owner) => ({
    status: 'IN_USE',
    currentAssignment: { projectOwnerId: owner },
  });
  assert.equal(canChangeEquipment(inUse('pm-1'), 'pm-1'), true);
  assert.equal(canChangeEquipment(inUse('pm-2'), 'pm-1'), false);
  assert.equal(canChangeEquipment(inUse('pm-2'), undefined), false);
  assert.equal(
    canChangeEquipment(
      { status: 'AVAILABLE', currentAssignment: null },
      'pm-1',
    ),
    true,
  );
  assert.equal(
    canChangeEquipment(
      { status: 'MAINTENANCE', currentAssignment: null },
      'pm-1',
    ),
    true,
  );
});

test('formatMyr uses RM with two decimals', () => {
  assert.equal(formatMyr(1850000), 'RM 1,850,000.00');
  assert.equal(formatMyr(0), 'RM 0.00');
  assert.equal(formatMyr(99.9), 'RM 99.90');
  assert.equal(formatMyr(Number.NaN), 'RM 0.00');
});
