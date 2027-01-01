import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createNotificationReadController,
  getNotificationHref,
  handleNotificationLinkClick,
} from './notifications.ts';

const projectId = 'a1234567-b123-4a12-8b12-1234567890ab';

function notification(overrides = {}) {
  return {
    id: 'notification-1',
    type: 'AI_SUMMARY_READY',
    title: 'New project summary',
    message: 'A new summary is ready.',
    projectId,
    projectName: 'Sample project',
    readAt: null,
    createdAt: '2026-12-23T12:00:00.000Z',
    ...overrides,
  };
}

test('all six notification types use their contract destinations', () => {
  assert.equal(getNotificationHref('PROJECT_ASSIGNED', projectId), null);
  assert.equal(getNotificationHref('BUDGET_ALERT', projectId), `/projects/${projectId}?tab=budget`);
  assert.equal(getNotificationHref('EXPENSE_APPROVED', projectId), `/projects/${projectId}?tab=budget`);
  assert.equal(getNotificationHref('EXPENSE_REJECTED', projectId), `/projects/${projectId}?tab=budget`);
  assert.equal(getNotificationHref('AI_SUMMARY_READY', projectId), `/projects/${projectId}?tab=insights`);
  assert.equal(getNotificationHref('DELAY_ANALYSIS_READY', projectId), `/projects/${projectId}?tab=analytics`);
});

test('US21 links distinguish task and milestone deadlines and preserve legacy null links', () => {
  const task = `/projects/${projectId}/tasks/0b1c2d3e-dddd-4e5f-9a6b-7c8d9e0f1a2b`;
  const milestone = `/projects/${projectId}?tab=overview`;
  assert.equal(getNotificationHref('TASK_ASSIGNED', projectId, task), task);
  assert.equal(getNotificationHref('MILESTONE_UPDATE', projectId, milestone), milestone);
  assert.equal(getNotificationHref('DEADLINE_APPROACHING', projectId, task), task);
  assert.equal(getNotificationHref('DEADLINE_APPROACHING', projectId, milestone), milestone);
  assert.equal(getNotificationHref('BUDGET_ALERT', projectId, null), `/projects/${projectId}?tab=budget`);
  assert.equal(getNotificationHref('PROJECT_ASSIGNED', projectId, null), null);
  assert.equal(getNotificationHref('DEADLINE_APPROACHING', projectId, null), null);
});

test('notification links cannot leave MARS or target a different project', () => {
  for (const link of [
    12, 'https://example.org', '//example.org', '/projects/other?tab=overview', '/admin/announcements',
    `/projects/${projectId}/tasks/..`, `/projects/${projectId}/tasks/%2F`,
    `/projects/${projectId}?tab=overview&next=other`,
  ]) assert.equal(getNotificationHref('TASK_ASSIGNED', projectId, link), null);
});

test('project IDs must be non-blank strings and valid string IDs are URL-encoded', () => {
  for (const id of ['', '   ', null, undefined, 42, {}, false]) {
    assert.equal(getNotificationHref('BUDGET_ALERT', id), null);
  }
  assert.equal(
    getNotificationHref('AI_SUMMARY_READY', 'project/with spaces'),
    '/projects/project%2Fwith%20spaces?tab=insights',
  );
});

test('only AI summary notifications open Insights and other types do not open the wrong tab', () => {
  assert.equal(getNotificationHref('AI_SUMMARY_READY', projectId), `/projects/${projectId}?tab=insights`);
  assert.equal(getNotificationHref('DELAY_ANALYSIS_READY', projectId), `/projects/${projectId}?tab=analytics`);
  for (const type of ['PROJECT_ASSIGNED', 'BUDGET_ALERT', 'EXPENSE_APPROVED', 'EXPENSE_REJECTED']) {
    const href = getNotificationHref(type, projectId);
    assert.notEqual(href?.includes('tab=insights'), true);
    assert.notEqual(href?.includes('tab=analytics'), true);
  }
});

test('clicking a linked unread notification closes the panel and marks it read', () => {
  let open = true;
  const marked = [];
  const item = notification();

  handleNotificationLinkClick(item, () => { open = false; }, (id) => marked.push(id));

  assert.equal(open, false);
  assert.deepEqual(marked, [item.id]);
});

test('clicking a linked read notification closes the panel without another mark-read request', () => {
  let open = true;
  const marked = [];
  const item = notification({ readAt: '2026-12-23T12:01:00.000Z' });

  handleNotificationLinkClick(item, () => { open = false; }, (id) => marked.push(id));

  assert.equal(open, false);
  assert.deepEqual(marked, []);
});

test('notification bell lets B start and finish its mark-read request while A is pending', async () => {
  const requested = [];
  const pending = new Set();
  const completed = [];
  const deferred = new Map();
  const controller = createNotificationReadController(
    (id) => {
      requested.push(id);
      return new Promise((resolve) => deferred.set(id, resolve));
    },
    {
      onPendingChange: (id, isPending) => {
        if (isPending) pending.add(id);
        else pending.delete(id);
      },
      onSuccess: (item) => completed.push(item.id),
      onError: (failure) => { throw failure; },
    },
  );

  // This is the handler used by each unread "Mark read" action in the bell.
  const clickMarkRead = (id) => controller.mark(id);
  const requestA = clickMarkRead('notification-A');
  assert.deepEqual(requested, ['notification-A']);
  assert.deepEqual([...pending], ['notification-A']);

  const requestB = clickMarkRead('notification-B');
  assert.deepEqual(requested, ['notification-A', 'notification-B']);
  assert.deepEqual([...pending], ['notification-A', 'notification-B']);

  deferred.get('notification-B')(notification({ id: 'notification-B', readAt: '2026-12-23T12:02:00.000Z' }));
  await requestB;
  assert.deepEqual(completed, ['notification-B']);
  assert.deepEqual([...pending], ['notification-A']);

  deferred.get('notification-A')(notification({ id: 'notification-A', readAt: '2026-12-23T12:03:00.000Z' }));
  await requestA;
  assert.deepEqual(completed, ['notification-B', 'notification-A']);
  assert.equal(pending.size, 0);
});

test('failed mark-read operations clear their own pending state and report the error', async () => {
  const pending = new Set();
  const errors = [];
  const controller = createNotificationReadController(
    async () => { throw new Error('offline'); },
    {
      onPendingChange: (id, isPending) => {
        if (isPending) pending.add(id);
        else pending.delete(id);
      },
      onSuccess: () => assert.fail('failed request must not succeed'),
      onError: (failure, id) => errors.push({ failure, id }),
    },
  );

  await controller.mark('notification-error');

  assert.equal(controller.isPending('notification-error'), false);
  assert.equal(pending.size, 0);
  assert.equal(errors[0].failure.message, 'offline');
  assert.equal(errors[0].id, 'notification-error');
});
