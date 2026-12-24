import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUDGET_BAR_FILL,
  formatMoneyRM,
  formatPercent,
  getBudgetAlertStyles,
  getBudgetBarPercent,
  getBudgetCsvFilename,
  getDaysLeftLabel,
  formatMonthLabel,
} from './budget.ts';
import {
  BUDGET_ALERT_LEVEL_LABELS,
  EXPENSE_CATEGORY_LABELS,
} from '../types/expenses.ts';
import { HEALTH_STATUS_LABELS } from '../types/dashboard.ts';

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
  assert.equal(BUDGET_ALERT_LEVEL_LABELS.NONE, 'On budget');
  assert.equal(BUDGET_ALERT_LEVEL_LABELS.BELOW_25, 'Under 25% left');
  assert.equal(BUDGET_ALERT_LEVEL_LABELS.BELOW_10, 'Under 10% left');
  assert.equal(BUDGET_ALERT_LEVEL_LABELS.EXHAUSTED, 'Budget used up');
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
test('getDaysLeftLabel never shows a negative "d left"', () => {
  assert.equal(
    getDaysLeftLabel({ daysRemaining: 199, isPastEndDate: false }),
    '199d left',
  );
  assert.equal(
    getDaysLeftLabel({ daysRemaining: 0, isPastEndDate: false }),
    '0d left',
  );
  assert.equal(
    getDaysLeftLabel({ daysRemaining: -12, isPastEndDate: true }),
    '12d overdue',
  );
  // COMPLETED project past its end date: isPastEndDate is false (contract §4.4)
  assert.equal(
    getDaysLeftLabel({ daysRemaining: -12, isPastEndDate: false }),
    'Ended 12d ago',
  );
  // COMPLETED early: positive days remaining must not read "Nd left"
  assert.equal(
    getDaysLeftLabel({ daysRemaining: 40, isPastEndDate: false }, 'Completed'),
    'Completed',
  );
  assert.equal(
    getDaysLeftLabel({ daysRemaining: -12, isPastEndDate: false }, 'COMPLETED'),
    'Completed',
  );
  assert.equal(
    getDaysLeftLabel({ daysRemaining: 40, isPastEndDate: false }, 'Active'),
    '40d left',
  );
});

test('progress fills are always navy; only badge and border carry the alert colour', () => {
  assert.equal(BUDGET_BAR_FILL, 'bg-brand-navy');
  for (const level of ['NONE', 'BELOW_25', 'BELOW_10', 'EXHAUSTED']) {
    const styles = getBudgetAlertStyles(level);
    assert.equal('bar' in styles, false);
    assert.ok(styles.badge.length > 0);
  }
});
