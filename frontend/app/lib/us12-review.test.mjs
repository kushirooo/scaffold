import { getAiNotice } from '../types/ai.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { POLICY_CATEGORY_LABELS, POLICY_IMAGE_READ_STATUS_LABELS } from '../types/policy.ts';
import { getMockAssistantReceiptBlob } from '../services/assistantMockService.ts';

const source = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('policy labels are centralized and match the contract wording', () => {
  assert.deepEqual(POLICY_CATEGORY_LABELS, {
    SAFETY: 'Safety', QUALITY: 'Quality', HR: 'HR & staff',
    FINANCE: 'Finance & expenses', PROJECT_DELIVERY: 'Project delivery', GENERAL: 'General',
  });
  assert.deepEqual(POLICY_IMAGE_READ_STATUS_LABELS, {
    PENDING: 'Reading', DONE: 'Read', FAILED: 'Could not read', SKIPPED: 'Not read (AI off)',
  });
});

test('demo receipt citations return a sample file and remain PM-only', async () => {
  const sample = await getMockAssistantReceiptBlob('e3a4b5c6-d7e8-490f-1a2b-3c4d5e6f7081', 'PROJECT_MANAGER');
  assert.equal(sample.type, 'text/plain');
  assert.match(await sample.text(), /SAMPLE RECEIPT[\s\S]*predefined demo information/);
  await assert.rejects(getMockAssistantReceiptBlob('e3a4b5c6-d7e8-490f-1a2b-3c4d5e6f7081', 'WORKER'), /Receipt not found/);
});

test('both assistant screens use the shared escalation dialog and the popup keeps the current conversation link', async () => {
  const chat = await source('../components/assistant/assistant-chat.tsx');
  const popup = await source('../components/assistant/assistant-launcher.tsx');
  assert.match(chat, /AssistantEscalationDialog/);
  assert.match(popup, /AssistantEscalationDialog/);
  assert.match(popup, /getAssistantConversationHref\(conversationId\)/);
  assert.match(popup, /getAssistantMessageMetadata\(message\)/);
  assert.match(chat, /getAssistantMessageMetadata\(message\)/);
});

test('Admin reply uses only the reply response and does not request a user conversation', async () => {
  const detail = await source('../components/assistant/escalation-detail.tsx');
  assert.match(detail, /replyToEscalation\(escalation\.id, \{ reply \}\)/);
  assert.doesNotMatch(detail, /getConversation\(updated\.conversationId\)/);
});

test('Admin escalation answer uses the shared readable answer-status labels', async () => {
  const detail = await source('../components/assistant/escalation-detail.tsx');
  assert.match(detail, /ANSWER_STATUS_LABELS\[escalation\.answerStatus\]/);
  assert.doesNotMatch(detail, /answerStatus\.replaceAll\('_', ' '\)/);
});

test('unpublishing a policy uses an outlined secondary button while publishing stays primary', async () => {
  const detail = await source('../components/policies/policy-detail.tsx');
  assert.match(detail, /policy\.status === 'PUBLISHED' \? 'border-border-default bg-white text-text-secondary hover:bg-section-alt' : 'border-brand-navy bg-brand-navy text-white hover:bg-brand-navy-raised'/);
  assert.match(detail, /policy\.status === 'PUBLISHED' \? 'Unpublish policy' : 'Publish policy'/);
});

test('citation file previews use authenticated downloads only', async () => {
  const citations = await source('../components/assistant/assistant-citations.tsx');
  assert.doesNotMatch(citations, /MockService|isUs12DemoMode/);
  assert.match(citations, /fetchAttachment\(attachmentId\)/);
});

test('policy image mutation reloads policy details and removal asks for confirmation', async () => {
  const detail = await source('../components/policies/policy-detail.tsx');
  const gallery = await source('../components/policies/policy-image-gallery.tsx');
  assert.match(detail, /policyService\.getPolicy\(policyId\)/);
  assert.doesNotMatch(detail, /updatedByName:\s*'Demo Admin'/);
  assert.match(gallery, /window\.confirm\(/);
  assert.match(gallery, /Uploading image…/);
  assert.doesNotMatch(gallery, /demoMode|MockService/);
});

test('assistant and policy screens use the real services and show availability', async () => {
  for (const file of ['assistant/assistant-chat','assistant/assistant-launcher','assistant/escalation-inbox','policies/policy-library']) {
    const screen = await source('../components/' + file + '.tsx');
    assert.doesNotMatch(screen, /isUs12DemoMode|MockService|us12ServiceMode|Please check your question and try again/);
    assert.match(screen, /api(Assistant|Policy)Service/);
    assert.match(screen, /<AiNotice /);
    assert.match(screen, /useAiStatus\(\)/);
    if (file === 'policies/policy-library') {
      assert.match(screen, /role === 'ADMIN' && <AdminAvailabilityNotice/);
    }
    if (file.startsWith('assistant/assistant-')) {
      assert.match(screen, /void refresh\(\)/);
      assert.ok(screen.indexOf('<AiNotice') < screen.indexOf('<textarea'));
    }
  }
});

test('AI notices show actionable diagnostics only on admin screens', () => {
  const aiNoticeText = (status, feature) => getAiNotice(status, feature)?.message ?? null;
  assert.equal(aiNoticeText(null, 'ASSISTANT'), null);
  assert.equal(aiNoticeText({ enabled: true, state: 'ON', reason: null }, 'ADMIN'), null);
  const missing = { enabled: false, state: 'NOT_SET_UP', reason: null };
  assert.match(aiNoticeText(missing, 'ASSISTANT'), /send it to an admin/);
  assert.match(aiNoticeText(missing, 'ADMIN'), /Add the DeepSeek key/);
  for (const [reason, detail] of Object.entries({
    KEY_REJECTED: /rejected/, NO_CREDIT: /no credit/, DAILY_LIMIT: /midnight/, PROVIDER_DOWN: /not responding/,
  })) {
    const status = { enabled: true, state: 'UNAVAILABLE', reason };
    assert.match(aiNoticeText(status, 'ADMIN'), detail);
    assert.doesNotMatch(aiNoticeText(status, 'ASSISTANT'), detail);
    assert.match(aiNoticeText(status, 'ASSISTANT'), /send it to an admin/);
  }
});

test('duplicate nested assistant routes are removed', async () => {
  for (const path of [
    '../app/policies/assistant/page.tsx',
    '../app/policies/assistant/layout.tsx',
    '../app/policies/assistant/escalations/page.tsx',
    '../app/policies/assistant/escalations/[escalationId]/page.tsx',
  ]) {
    await assert.rejects(source(path), { code: 'ENOENT' });
  }
});
