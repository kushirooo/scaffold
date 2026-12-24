import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createAiSummaryApiService,
} from '../services/aiSummaryService.ts';
import {
  MOCK_AI_SUMMARY,
  MOCK_EVENT_AI_SUMMARY,
  MOCK_MANUAL_AI_SUMMARY,
  mockAiSummaryService,
} from '../services/aiSummaryMockService.ts';
import { latestEligibleAiDigestItems } from './ai-summary-helpers.ts';
import { HEALTH_STATUS_LABELS } from '../types/milestone.ts';

const summary = {
  id: 'summary-1',
  projectId: 'project/id',
  trigger: 'MANUAL',
  triggerReason: null,
  focus: 'RISKS',
  periodStart: '2026-12-17T00:00:00.000Z',
  periodEnd: '2026-12-18T00:00:00.000Z',
  bullets: [
    {
      text: 'One permitted API bullet.',
      area: 'TASKS',
      reason: 'Supplied reason.',
      evidence: ['F1'],
    },
  ],
  facts: [{ id: 'F1', type: 'TASK', text: 'Task changed.' }],
  source: 'RULES',
  model: null,
  generatedAt: '2026-12-18T00:00:00.000Z',
  requestedByName: 'PM User',
};

function createRequest(responses) {
  const calls = [];
  const request = async (path, init) => {
    calls.push({ path, init });
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return next;
  };
  return { request, calls };
}

test('summary API wrappers unwrap history, generate and digest envelopes without requesting AI status', async () => {
  const digest = [{
    projectId: 'project/id',
    projectName: 'Example project',
    summary: {
      id: 'digest-1',
      trigger: 'DAILY',
      focus: 'GENERAL',
      bullets: [{ text: 'Digest point.' }],
      source: 'AI',
      model: 'mock-model',
      generatedAt: '2026-12-18T00:00:00.000Z',
    },
  }];
  const { request, calls } = createRequest([
    { data: [summary] },
    { message: 'Summary created.', data: summary },
    { data: digest },
  ]);
  const service = createAiSummaryApiService(request);

  assert.deepEqual(await service.fetchProjectAiSummaries('project/id'), [summary]);
  assert.deepEqual(await service.generateProjectAiSummary('project/id', 'RISKS'), summary);
  assert.deepEqual(await service.fetchAiSummaryDigest(), digest);
  assert.equal('getAiStatus' in service, false);

  assert.deepEqual(calls.map(({ path }) => path), [
    '/projects/project%2Fid/ai-summaries',
    '/projects/project%2Fid/ai-summaries',
    '/ai-summaries/digest',
  ]);
  assert.equal(calls[0].init, undefined);
  assert.equal(calls[1].init.method, 'POST');
  assert.deepEqual(JSON.parse(calls[1].init.body), { focus: 'RISKS' });
  assert.equal(calls[2].init, undefined);
});

test('API summary wrapper errors propagate unchanged and do not substitute mock values', async () => {
  const failure = new Error('Backend unavailable');
  const { request } = createRequest([failure]);
  const service = createAiSummaryApiService(request);

  await assert.rejects(
    service.fetchProjectAiSummaries('project-1'),
    (error) => error === failure,
  );
  assert.equal('getAiStatus' in service, false);
  assert.equal('getAiStatus' in mockAiSummaryService, false);
});

test('representative mock summaries cover task, milestone, budget and RULES scenarios', () => {
  for (const sample of [MOCK_AI_SUMMARY, MOCK_EVENT_AI_SUMMARY, MOCK_MANUAL_AI_SUMMARY]) {
    assert.ok(sample.bullets.length >= 3 && sample.bullets.length <= 5);
  }
  assert.deepEqual(
    new Set(MOCK_AI_SUMMARY.bullets.map((bullet) => bullet.area)),
    new Set(['TASKS', 'MILESTONES', 'BUDGET']),
  );
  assert.equal(MOCK_MANUAL_AI_SUMMARY.source, 'RULES');
  assert.equal(MOCK_MANUAL_AI_SUMMARY.model, null);
});

test('sample summaries are labelled as rules only in test fixtures', () => {
  assert.equal(MOCK_AI_SUMMARY.source, 'RULES');
  assert.equal(MOCK_AI_SUMMARY.model, null);
  assert.equal(MOCK_EVENT_AI_SUMMARY.source, 'RULES');
  assert.equal(MOCK_EVENT_AI_SUMMARY.model, null);
});

test('event sample facts exactly support the event bullets', () => {
  const citedFactIds = new Set(
    MOCK_EVENT_AI_SUMMARY.bullets.flatMap((bullet) => bullet.evidence),
  );
  const eventFactIds = new Set(MOCK_EVENT_AI_SUMMARY.facts.map((fact) => fact.id));

  assert.equal(MOCK_EVENT_AI_SUMMARY.bullets.length, 3);
  assert.deepEqual(eventFactIds, citedFactIds);
  assert.ok(
    MOCK_EVENT_AI_SUMMARY.bullets.every((bullet) =>
      bullet.evidence.every((factId) => eventFactIds.has(factId)),
    ),
  );
});

test('mock history and digest refresh dates, stay ordered and keep automatic focus GENERAL', async () => {
  const sevenDaysInMs = 7 * 24 * 60 * 60 * 1000;
  const history = await mockAiSummaryService.fetchProjectAiSummaries('project-1');

  assert.deepEqual(history.map((item) => item.trigger), ['DAILY', 'EVENT']);
  assert.ok(history.every((item) => item.focus === 'GENERAL'));
  assert.ok(Date.parse(history[0].generatedAt) > Date.parse(history[1].generatedAt));
  for (const item of history) {
    const periodStart = Date.parse(item.periodStart);
    const periodEnd = Date.parse(item.periodEnd);
    const generatedAt = Date.parse(item.generatedAt);
    assert.ok(periodStart < periodEnd && periodEnd <= generatedAt);
    assert.ok(generatedAt <= Date.now());
    assert.ok(Date.now() - generatedAt < sevenDaysInMs);
  }

  const digest = await mockAiSummaryService.fetchAiSummaryDigest();
  const eligibleDigest = latestEligibleAiDigestItems(digest, Date.now());
  assert.equal(eligibleDigest.length, digest.length);
  assert.ok(eligibleDigest.every((item) => item.summary.focus === 'GENERAL'));
  assert.ok(
    Date.parse(eligibleDigest[0].summary.generatedAt) >
      Date.parse(eligibleDigest[1].summary.generatedAt),
  );
  assert.ok(eligibleDigest.every((item) => Date.now() - Date.parse(item.summary.generatedAt) < sevenDaysInMs));

  const generated = await mockAiSummaryService.generateProjectAiSummary('project-1', 'RISKS');
  assert.equal(generated.trigger, 'MANUAL');
  assert.equal(generated.focus, 'RISKS');
  assert.ok(Math.abs(Date.now() - Date.parse(generated.generatedAt)) < 5_000);
  assert.ok(Date.parse(generated.periodStart) < Date.parse(generated.periodEnd));
  assert.equal(generated.periodEnd, generated.generatedAt);

  const milestoneFact = MOCK_AI_SUMMARY.facts.find((fact) => fact.id === 'F3');
  assert.ok(milestoneFact?.text.includes('YELLOW'));
  assert.ok(milestoneFact?.text.includes(HEALTH_STATUS_LABELS.YELLOW));
  const sampleText = [
    ...MOCK_AI_SUMMARY.bullets.map((bullet) => bullet.text),
    ...MOCK_AI_SUMMARY.facts.map((fact) => fact.text),
    ...MOCK_EVENT_AI_SUMMARY.bullets.map((bullet) => bullet.text),
    ...MOCK_MANUAL_AI_SUMMARY.bullets.map((bullet) => bullet.text),
  ].join(' ');
  assert.doesNotMatch(sampleText, /\bat risk\b/i);
});

test('mock generation changes summary content to match each selected focus', async () => {
  const focuses = ['GENERAL', 'PROGRESS', 'RISKS', 'DELAYS', 'BUDGET'];
  const summaries = await Promise.all(
    focuses.map((focus) =>
      mockAiSummaryService.generateProjectAiSummary('project-1', focus),
    ),
  );
  const bulletsByFocus = Object.fromEntries(
    summaries.map((summary) => [summary.focus, summary.bullets.map((bullet) => bullet.text)]),
  );

  assert.equal(new Set(Object.values(bulletsByFocus).map((bullets) => bullets.join('|'))).size, 5);
  assert.match(bulletsByFocus.GENERAL.join(' '), /task|milestone|budget/i);
  assert.match(bulletsByFocus.PROGRESS.join(' '), /completed|complete|progress/i);
  assert.match(bulletsByFocus.RISKS.join(' '), /overdue|at risk|budget/i);
  assert.match(bulletsByFocus.DELAYS.join(' '), /overdue|missed|moved three days/i);
  assert.match(bulletsByFocus.BUDGET.join(' '), /budget|expenses|remains/i);

  for (const [index, summary] of summaries.entries()) {
    assert.equal(summary.focus, focuses[index]);
    assert.equal(summary.source, 'RULES');
    assert.equal(summary.model, null);
    assert.ok(summary.bullets.length >= 3 && summary.bullets.length <= 5);
    assert.ok(summary.bullets.every((bullet) => bullet.reason.includes('Generated without AI')));
    assert.ok(
      summary.bullets.every((bullet) =>
        bullet.evidence.every((factId) => summary.facts.some((fact) => fact.id === factId)),
      ),
    );
  }
});
