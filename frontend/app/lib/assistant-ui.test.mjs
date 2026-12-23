import test from 'node:test';
import assert from 'node:assert/strict';
import { ANSWER_STATUS_LABELS, getAssistantConversationHref, getAssistantMessageMetadata } from './assistant-ui.ts';

test('assistant answer status labels use readable contract wording', () => {
  assert.deepEqual(ANSWER_STATUS_LABELS, {
    ANSWERED: 'Answered',
    OUT_OF_SCOPE: 'Not in the system',
    AI_DISABLED: 'Assistant not set up',
    UNAVAILABLE: 'Assistant unavailable',
  });
});

test('full assistant destination preserves the selected conversation id safely', () => {
  assert.equal(getAssistantConversationHref(), '/assistant');
  assert.equal(getAssistantConversationHref('conversation/id with space'), '/assistant?conversationId=conversation%2Fid%20with%20space');
});

test('assistant message metadata includes source, model and readable status when supplied', () => {
  const base = {
    id: 'message', conversationId: 'conversation', role: 'ASSISTANT', text: 'Answer',
    status: 'ANSWERED', citations: [], source: 'AI', model: 'deepseek-chat', authorName: null,
    escalation: null, createdAt: '2026-12-23T08:00:00Z',
  };
  assert.deepEqual(getAssistantMessageMetadata(base), ['Answered', 'AI-generated', 'deepseek-chat']);
  assert.deepEqual(getAssistantMessageMetadata({ ...base, status: null, source: 'RULES', model: null }), ['Generated without AI']);
});
