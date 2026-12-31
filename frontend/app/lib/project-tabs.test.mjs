import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canViewBudgetSummary,
  canViewBudgetTab,
  getVisibleTabs,
  resolveProjectTab,
} from './project-tabs.ts';

const owner = { id: 'u1', role: 'PROJECT_MANAGER' };
const project = { ownerId: 'u1' };

test('canViewBudgetTab is true only for the owning Project Manager', () => {
  assert.equal(canViewBudgetTab(owner, project), true);
  assert.equal(
    canViewBudgetTab({ id: 'u2', role: 'PROJECT_MANAGER' }, project),
    false,
  );
  assert.equal(canViewBudgetTab({ id: 'u1', role: 'WORKER' }, project), false);
  assert.equal(canViewBudgetTab({ id: 'u1', role: 'ADMIN' }, project), false);
  assert.equal(canViewBudgetTab(null, project), false);
  assert.equal(canViewBudgetTab(owner, null), false);
});

test('getVisibleTabs adds Budget & Expenses and AI Insights only when allowed', () => {
  assert.deepEqual(
    getVisibleTabs(false).map((t) => t.id),
    ['overview', 'analytics', 'history'],
  );
  assert.deepEqual(
    getVisibleTabs(true).map((t) => t.id),
    ['overview', 'analytics', 'history', 'budget'],
  );
  assert.deepEqual(
    getVisibleTabs(false, true).map((t) => t.id),
    ['overview', 'analytics', 'history', 'insights'],
  );
  const all = getVisibleTabs(true, true);
  assert.deepEqual(
    all.map((t) => t.id),
    ['overview', 'analytics', 'history', 'budget', 'insights'],
  );
  assert.deepEqual(
    all.map((t) => t.label),
    [
      'Milestones & Tasks',
      'Delay Analytics',
      'Delay History',
      'Budget & Expenses',
      'AI Insights',
    ],
  );
});

test('resolveProjectTab falls back to overview for hidden or unknown tabs', () => {
  assert.equal(resolveProjectTab('budget', true), 'budget');
  assert.equal(resolveProjectTab('budget', false), 'overview');
  assert.equal(resolveProjectTab('budget', false, true), 'overview');
  assert.equal(resolveProjectTab('insights', false, true), 'insights');
  assert.equal(resolveProjectTab('insights', true, true), 'insights');
  assert.equal(resolveProjectTab('insights', true, false), 'overview');
  assert.equal(resolveProjectTab('insights', true), 'overview');
  assert.equal(resolveProjectTab('history', false), 'history');
  assert.equal(resolveProjectTab('public', true, true), 'overview');
  assert.equal(resolveProjectTab('public', true, true, true), 'public');
  assert.deepEqual(getVisibleTabs(true, true, true).at(-1), { id: 'public', label: 'Public page' });
  assert.equal(resolveProjectTab('nope', true, true), 'overview');
  assert.equal(resolveProjectTab(null, true, true), 'overview');
});

test('canViewBudgetSummary follows the same owning-PM rule as the tab', () => {
  assert.equal(canViewBudgetSummary(owner, project), true);
  assert.equal(
    canViewBudgetSummary({ id: 'u2', role: 'PROJECT_MANAGER' }, project),
    false,
  );
  assert.equal(canViewBudgetSummary({ id: 'u1', role: 'WORKER' }, project), false);
  assert.equal(canViewBudgetSummary(owner, null), false);
  assert.equal(canViewBudgetSummary(undefined, project), false);
});
