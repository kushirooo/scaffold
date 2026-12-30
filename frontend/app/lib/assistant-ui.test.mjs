import test from 'node:test';
import assert from 'node:assert/strict';
import { ANSWER_STATUS_LABELS, describeEscalateFailure, describeReplyFailure, getAssistantConversationHref, getAssistantMessageMetadata, parseAssistantMessageBlocks } from './assistant-ui.ts';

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

test('an ALREADY_ESCALATED failure tells the dialog to refresh, and other failures keep their message', () => {
  const already = Object.assign(new Error('This answer has already been sent to an admin.'), { code: 'ALREADY_ESCALATED' });
  assert.deepEqual(describeEscalateFailure(already), { message: 'This answer has already been sent to an admin.', alreadyEscalated: true });
  assert.deepEqual(describeEscalateFailure(new Error('Server is down.')), { message: 'Server is down.', alreadyEscalated: false });
  assert.deepEqual(describeEscalateFailure({ code: 'ALREADY_ESCALATED' }), { message: 'The answer could not be escalated.', alreadyEscalated: true });
  assert.deepEqual(describeEscalateFailure('boom'), { message: 'The answer could not be escalated.', alreadyEscalated: false });
  assert.equal(describeEscalateFailure({ code: 42 }).alreadyEscalated, false);
});

test('an ESCALATION_CLOSED failure shows the already-answered text, and other failures keep their message', () => {
  const closed = Object.assign(new Error('This question already has a reply.'), { code: 'ESCALATION_CLOSED' });
  assert.deepEqual(describeReplyFailure(closed), { message: 'This question already has a reply.', closed: true });
  assert.deepEqual(describeReplyFailure(new Error('Reply is too long.')), { message: 'Reply is too long.', closed: false });
  assert.deepEqual(describeReplyFailure({ code: 'ESCALATION_CLOSED' }), { message: 'Reply could not be sent.', closed: true });
  assert.deepEqual(describeReplyFailure(null), { message: 'Reply could not be sent.', closed: false });
});

test('the escalation dialog and detail use the shared failure helpers', async () => {
  const { readFile } = await import('node:fs/promises');
  const dialog = await readFile(new URL('../components/assistant/assistant-escalation-dialog.tsx', import.meta.url), 'utf8');
  const detail = await readFile(new URL('../components/assistant/escalation-detail.tsx', import.meta.url), 'utf8');
  assert.match(dialog, /describeEscalateFailure\(failure\)/);
  assert.match(dialog, /outcome\.alreadyEscalated\) void onAlreadyEscalated/);
  assert.match(detail, /describeReplyFailure\(failure\)/);
  assert.match(detail, /outcome\.closed\) setReloadKey/);
});

test('parseAssistantMessageBlocks formats paragraphs and bullet lists as plain-text blocks', () => {
  assert.deepEqual(parseAssistantMessageBlocks('Single short answer.'), [
    { kind: 'paragraph', text: 'Single short answer.' },
  ]);
  assert.deepEqual(
    parseAssistantMessageBlocks('Here is the status:\n- Pour slab (Overdue)\n- Paint wall (Pending)\n\nNext step follows.'),
    [
      { kind: 'paragraph', text: 'Here is the status:' },
      { kind: 'list', items: ['Pour slab (Overdue)', 'Paint wall (Pending)'] },
      { kind: 'paragraph', text: 'Next step follows.' },
    ],
  );
  assert.deepEqual(
    parseAssistantMessageBlocks('• First item\n<script>alert(1)</script>'),
    [
      { kind: 'list', items: ['First item'] },
      { kind: 'paragraph', text: '<script>alert(1)</script>' },
    ],
  );
});
