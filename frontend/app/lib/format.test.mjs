import test from 'node:test';
import assert from 'node:assert/strict';

import { formatDate, formatDateTime, formatMoney, formatMonthYear } from './format.ts';

test('formatDate writes DD MMM YYYY without shifting calendar dates', () => {
  assert.equal(formatDate('2027-01-12'), '12 Jan 2027');
  assert.equal(formatDate('2026-09-02'), '02 Sep 2026');
  assert.equal(formatDate('2026-12-31'), '31 Dec 2026');
});

test('formatDate converts instants to Kuala Lumpur dates', () => {
  // 20:00 UTC on 31 Dec is already 1 Jan in Malaysia (UTC+8).
  assert.equal(formatDate('2026-12-31T20:00:00.000Z'), '01 Jan 2027');
  assert.equal(formatDate(new Date('2026-09-27T05:00:00.000Z')), '27 Sep 2026');
  assert.equal(formatDate('2026-12-31T20:00:00.000Z', '—', 'UTC'), '31 Dec 2026');
});

test('formatDate falls back for empty or invalid input', () => {
  assert.equal(formatDate(null), '—');
  assert.equal(formatDate(undefined), '—');
  assert.equal(formatDate(''), '—');
  assert.equal(formatDate('nope'), '—');
  assert.equal(formatDate('nope', 'nope'), 'nope');
});

test('formatDateTime writes 12-hour time with the MYT label', () => {
  assert.equal(formatDateTime('2027-01-12T06:05:00.000Z'), '12 Jan 2027, 2:05 PM MYT');
  assert.equal(formatDateTime('2026-12-06T00:05:00.000Z'), '06 Dec 2026, 8:05 AM MYT');
  assert.equal(formatDateTime('bad'), '—');
});

test('formatMonthYear uses three-letter months', () => {
  assert.equal(formatMonthYear('2026-09'), 'Sep 2026');
  assert.equal(formatMonthYear('2026-12'), 'Dec 2026');
  assert.equal(formatMonthYear('x'), 'x');
});

test('formatMoney writes RM with a space and two decimals', () => {
  assert.equal(formatMoney(58900.99), 'RM 58,900.99');
  assert.equal(formatMoney('125000.5'), 'RM 125,000.50');
  assert.equal(formatMoney(-1000), '-RM 1,000.00');
  assert.equal(formatMoney(null), 'RM 0.00');
});
