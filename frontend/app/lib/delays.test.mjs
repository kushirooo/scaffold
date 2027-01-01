import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DELAY_CATEGORY_BADGE,
  DELAY_CATEGORY_LABELS,
  DELAY_CATEGORY_ORDER,
  formatDelayDate,
  formatDelayDateTime,
  formatMonthLabel,
  niceAxisTicks,
  pluralize,
} from './delays.ts';

test('category maps cover all six categories with distinct badges', () => {
  assert.equal(DELAY_CATEGORY_ORDER.length, 6);
  for (const c of DELAY_CATEGORY_ORDER) assert.ok(DELAY_CATEGORY_LABELS[c]);
  assert.equal(new Set(Object.values(DELAY_CATEGORY_BADGE)).size, 6);
});

test('formatDelayDate formats YYYY-MM-DD', () => {
  assert.equal(formatDelayDate('2026-12-03'), '03 Dec 2026');
  assert.equal(formatDelayDate('bad'), 'bad');
});

test('formatDelayDateTime uses Asia/Kuala_Lumpur', () => {
  assert.equal(
    formatDelayDateTime('2026-12-06T12:33:00.000Z'),
    '06 Dec 2026, 8:33 PM MYT',
  );
  assert.equal(
    formatDelayDateTime('2026-12-06T00:05:00.000Z'),
    '06 Dec 2026, 8:05 AM MYT',
  );
  assert.equal(formatDelayDateTime('nope'), 'nope');
});

test('formatMonthLabel', () => {
  assert.equal(formatMonthLabel('2026-07'), 'Jul 2026');
  assert.equal(formatMonthLabel('x'), 'x');
});

test('niceAxisTicks', () => {
  assert.deepEqual(niceAxisTicks(7), [0, 2, 4, 6, 8]);
  assert.deepEqual(niceAxisTicks(0), [0, 1]);
  assert.deepEqual(niceAxisTicks(1), [0, 1]);
  assert.deepEqual(niceAxisTicks(4), [0, 1, 2, 3, 4]);
  assert.deepEqual(niceAxisTicks(18), [0, 5, 10, 15, 20]);
});

test('pluralize', () => {
  assert.equal(pluralize(1, 'delay record'), '1 delay record');
  assert.equal(pluralize(7, 'delay record'), '7 delay records');
  assert.equal(pluralize(0, 'delay record'), '0 delay records');
});

test('formatDelayDateTime writes September as Sep', () => {
  assert.equal(
    formatDelayDateTime('2026-09-27T05:00:00.000Z'),
    '27 Sep 2026, 1:00 PM MYT',
  );
});
