import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SEVERITY_LABELS,
  PRIORITY_LABELS,
  getSeverityStyles,
  getPriorityStyles,
  formatAnalyzedDate,
  hasAnyIndicator,
} from './delay-analysis.ts';

test('severity and priority labels are readable plain language', () => {
  assert.equal(SEVERITY_LABELS.LOW, 'Low');
  assert.equal(SEVERITY_LABELS.MEDIUM, 'Medium');
  assert.equal(SEVERITY_LABELS.HIGH, 'High');
  assert.equal(SEVERITY_LABELS.CRITICAL, 'Critical');
  assert.equal(PRIORITY_LABELS.HIGH, 'High priority');
});

test('getSeverityStyles returns distinct classes for each level', () => {
  assert.match(getSeverityStyles('CRITICAL').badge, /red/);
  assert.match(getSeverityStyles('HIGH').badge, /orange/);
  assert.match(getSeverityStyles('MEDIUM').badge, /amber/);
  assert.match(getSeverityStyles('LOW').badge, /emerald/);
});

test('getPriorityStyles returns distinct classes', () => {
  assert.match(getPriorityStyles('HIGH'), /red/);
  assert.match(getPriorityStyles('MEDIUM'), /amber/);
  assert.match(getPriorityStyles('LOW'), /slate/);
});

test('formatAnalyzedDate handles invalid date strings safely', () => {
  assert.equal(formatAnalyzedDate('not-a-date'), 'not-a-date');
  assert.notEqual(formatAnalyzedDate('2026-12-22T03:00:00Z'), '');
});

test('hasAnyIndicator detects overdue tasks, missed milestones, or budget overrun', () => {
  assert.equal(hasAnyIndicator(0, 0, 0), false);
  assert.equal(hasAnyIndicator(2, 0, 0), true);
  assert.equal(hasAnyIndicator(0, 1, 0), true);
  assert.equal(hasAnyIndicator(0, 0, 500), true);
});