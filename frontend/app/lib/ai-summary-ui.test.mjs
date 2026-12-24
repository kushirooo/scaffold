import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ApiError } from './api.ts';
import { shouldShowAiSummaryRetryHint } from './ai-summary-helpers.ts';
import { SUMMARY_TRIGGER_LABELS } from '../types/ai-summary.ts';

const readSource = (relativePath) =>
  readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf8');

const insights = readSource('../components/projects/ai-insights.tsx');
const digest = readSource('../components/dashboard/ai-digest-card.tsx');
const tabs = readSource('../components/projects/project-tabs.tsx');
const service = readSource('../services/aiSummaryService.ts');

test('summary loading is independent from the status endpoint', () => {
  assert.doesNotMatch(service, /getAiStatus|\/ai\/status/);
  assert.doesNotMatch(insights, /getAiStatus|Promise\.all\(/);
  assert.match(insights, /fetchProjectAiSummaries\(projectId\)/);
});

test('both summary screens use the API and shared availability notice without demo data', () => {
  for (const screen of [insights, digest]) {
    assert.match(screen, /useAiStatus\(\)/);
    assert.match(screen, /<AiNotice feature="SUMMARY"/);
    assert.match(screen, /apiAiSummaryService/);
    assert.doesNotMatch(screen, /isDemoMode|serviceMode/);
  }
  assert.match(insights, /created.source === 'RULES'\) void refresh\(\)/);
  assert.doesNotMatch(service, /AI_SUMMARY_SERVICE_MODE|aiSummaryMockService/);
});

test('digest navigation opens the encoded project Insights tab', () => {
  assert.match(
    digest,
    /href=\{`\/projects\/\$\{encodeURIComponent\(projectId\)\}\?tab=insights`\}/,
  );
});

test('trigger labels follow the Sprint 3 wording', () => {
  assert.deepEqual(SUMMARY_TRIGGER_LABELS, {
    DAILY: 'Daily',
    EVENT: 'Major event',
    MANUAL: 'On request',
  });
});

test('project tab label is AI Insights while its URL id remains insights', () => {
  assert.match(tabs, /id: 'insights' as const, label: 'AI Insights'/);
});

test('only manual summaries with a nonblank requester show the requester name', () => {
  assert.match(
    insights,
    /summary\.trigger === 'MANUAL' && summary\.requestedByName\?\.trim\(\)/,
  );
  assert.match(insights, /summary\.requestedByName\.trim\(\)/);
});

test('HTTP 429 preserves the server message and suppresses added retry guidance', () => {
  const message = 'Summary generation is rate limited. Try again later.';
  const error = new ApiError(message, 429);
  assert.equal(error.message, message);
  assert.equal(shouldShowAiSummaryRetryHint(error.status), false);
  assert.match(insights, /\{generationError\}/);
  assert.match(insights, /shouldShowAiSummaryRetryHint\(generationErrorStatus\)/);
});
