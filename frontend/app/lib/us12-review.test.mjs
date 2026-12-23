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

test('citation file preview uses demo fixtures in mock mode and authenticated downloads in API mode', async () => {
  const citations = await source('../components/assistant/assistant-citations.tsx');
  assert.match(citations, /isUs12DemoMode\(\)/);
  assert.match(citations, /getMockAssistantReceiptBlob/);
  assert.match(citations, /getMockPolicyImageBlob/);
  assert.match(citations, /fetchAttachment\(attachmentId\)/);
});

test('policy image mutation reloads policy details and removal asks for confirmation', async () => {
  const detail = await source('../components/policies/policy-detail.tsx');
  const gallery = await source('../components/policies/policy-image-gallery.tsx');
  assert.match(detail, /policyService\.getPolicy\(policyId\)/);
  assert.doesNotMatch(detail, /updatedByName:\s*'Demo Admin'/);
  assert.match(gallery, /window\.confirm\(/);
  assert.match(gallery, /demoMode \? 'Uploading sample image…' : 'Uploading image…'/);
});

test('demo-only assistant wording is gated and API errors show only the server message', async () => {
  const chat = await source('../components/assistant/assistant-chat.tsx');
  const popup = await source('../components/assistant/assistant-launcher.tsx');
  assert.match(chat, /isUs12DemoMode\(\) \? 'Preparing sample response/);
  assert.match(chat, /isUs12DemoMode\(\) \? 'Sample replies are prewritten/);
  assert.doesNotMatch(chat, /Please check your question and try again/);
  assert.match(popup, /isUs12DemoMode\(\) &&/);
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
