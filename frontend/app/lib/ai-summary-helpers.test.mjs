import { getNotificationHref } from './notifications.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAccessProjectAiInsights,
  latestEligibleAiDigestItems,
} from './ai-summary-helpers.ts';

const digestItem = (projectId, generatedAt, text = projectId) => ({
  projectId,
  projectName: `Project ${projectId}`,
  summary: {
    id: `summary-${projectId}-${generatedAt}`,
    trigger: 'DAILY',
    focus: 'GENERAL',
    bullets: [{ text }],
    source: 'AI',
    model: 'mock-model',
    generatedAt,
  },
});

test('digest includes the seven-day boundary, keeps items later than the browser clock, chooses the newest per project, and sorts newest first', () => {
  const now = Date.parse('2026-12-19T12:00:00.000Z');
  const boundary = '2026-12-12T12:00:00.000Z';
  const items = [
    digestItem('boundary', boundary),
    digestItem('old', '2026-12-12T11:59:59.999Z'),
    digestItem('future', '2026-12-19T12:00:00.001Z'),
    digestItem('same', '2026-12-18T08:00:00.000Z', 'older'),
    digestItem('same', '2026-12-19T08:00:00.000Z', 'newer'),
  ];

  const result = latestEligibleAiDigestItems(items, now);
  assert.deepEqual(result.map((item) => item.projectId), [
    'future',
    'same',
    'boundary',
  ]);
  assert.equal(result[1].summary.bullets[0].text, 'newer');
});

test('digest is limited to ten projects and ignores invalid timestamps', () => {
  const now = Date.parse('2026-12-19T12:00:00.000Z');
  const projects = Array.from({ length: 12 }, (_, index) =>
    digestItem(`p${index}`, new Date(now - index * 60_000).toISOString()),
  );
  projects.push(digestItem('invalid', 'not-a-date'));

  const result = latestEligibleAiDigestItems(projects, now);
  assert.equal(result.length, 10);
  assert.deepEqual(result.map((item) => item.projectId), [
    'p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9',
  ]);
});

test('only AI summary notifications get an Insights destination', () => {
  assert.equal(
    getNotificationHref('AI_SUMMARY_READY', 'project/id'),
    '/projects/project%2Fid?tab=insights',
  );
  assert.equal(getNotificationHref('PROJECT_ASSIGNED', 'project-1'), null);
});

test('only the owning Project Manager can access project AI Insights', () => {
  assert.equal(canAccessProjectAiInsights('PROJECT_MANAGER', 'pm-1', 'pm-1'), true);
  assert.equal(canAccessProjectAiInsights('PROJECT_MANAGER', 'pm-2', 'pm-1'), false);
  assert.equal(canAccessProjectAiInsights('WORKER', 'worker-1', 'pm-1'), false);
  assert.equal(canAccessProjectAiInsights('ADMIN', 'admin-1', 'pm-1'), false);
  assert.equal(canAccessProjectAiInsights('VIEWER', 'viewer-1', 'pm-1'), false);
  assert.equal(canAccessProjectAiInsights(undefined, undefined, 'pm-1'), false);
});
