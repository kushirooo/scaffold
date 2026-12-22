import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUDGET_ALERT_LABELS,
  EXPENSE_CATEGORY_LABELS,
  HEALTH_STATUS_LABELS,
  formatMoneyRM,
  formatPercent,
  getBudgetBarPercent,
  getBudgetCsvFilename,
  formatMonthLabel,
} from './budget.ts';

test('formatMoneyRM formats positive, zero, and negative amounts in RM', () => {
  assert.equal(formatMoneyRM(4250), 'RM 4,250.00');
  assert.equal(formatMoneyRM(512300.5), 'RM 512,300.50');
  assert.equal(formatMoneyRM(0), 'RM 0.00');
  assert.equal(formatMoneyRM(-125.5), '-RM 125.50');
});

test('formatPercent handles null, undefined, and decimals', () => {
  assert.equal(formatPercent(65), '65.0%');
  assert.equal(formatPercent(35.46), '35.5%');
  assert.equal(formatPercent(null), '—');
  assert.equal(formatPercent(undefined), '—');
});

test('getBudgetBarPercent clamps between 0 and 100', () => {
  assert.equal(getBudgetBarPercent(null), 0);
  assert.equal(getBudgetBarPercent(-5), 0);
  assert.equal(getBudgetBarPercent(48.4), 48);
  assert.equal(getBudgetBarPercent(135), 100);
});

test('labels match contract enums', () => {
  assert.equal(BUDGET_ALERT_LABELS.NONE, 'On budget');
  assert.equal(BUDGET_ALERT_LABELS.BELOW_25, 'Under 25% left');
  assert.equal(BUDGET_ALERT_LABELS.BELOW_10, 'Under 10% left');
  assert.equal(BUDGET_ALERT_LABELS.EXHAUSTED, 'Budget used up');
  assert.equal(EXPENSE_CATEGORY_LABELS.PERMITS_FEES, 'Permits & fees');
  assert.equal(HEALTH_STATUS_LABELS.RED, 'Urgent');
});

test('getBudgetCsvFilename matches contract §11.2 pattern', () => {
  assert.equal(
    getBudgetCsvFilename('abc-123', '2026-12-13'),
    'project-abc-123-budget-summary-2026-12-13.csv'
  );
});

test('formatMonthLabel formats YYYY-MM cleanly', () => {
  assert.equal(formatMonthLabel('2026-12'), 'Dec 2026');
  assert.equal(formatMonthLabel('invalid'), 'invalid');
});