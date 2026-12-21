import test from 'node:test';
import assert from 'node:assert/strict';
import { createAssistantApiService } from '../services/assistantService.ts';

const conversation = { id: 'conversation/id', title: 'Question', createdAt: '2026-12-20T01:00:00Z', lastMessageAt: '2026-12-20T01:00:01Z', messages: [] };
const escalation = { id: 'escalation/id', status: 'OPEN', conversationId: 'conversation/id', messageId: 'message/id', askedBy: { id: 'worker', name: 'Worker', role: 'WORKER' }, question: 'Question?', answer: 'Answer.', answerStatus: 'ANSWERED', citations: [], note: null, reply: null, repliedByName: null, repliedAt: null, createdAt: '2026-12-20T01:00:00Z' };

test('assistant API wrapper prepares conversation and escalation contract requests', async () => {
  const calls = [];
  const responses = [
    { message: 'Answer ready.', data: { conversation: { id: 'conversation/id', title: 'Question' }, question: {}, answer: {} } },
    { data: [{ id: 'conversation/id' }] },
    { data: conversation },
    { message: 'Question sent to an admin.', data: escalation },
    { data: [escalation] },
    { message: 'Reply sent.', data: { ...escalation, status: 'ANSWERED' } },
  ];
  const service = createAssistantApiService(async (path, init) => {
    calls.push({ path, init });
    return responses[calls.length - 1];
  });
  await service.ask({ question: 'Question?', conversationId: 'conversation/id' });
  await service.listConversations({ search: 'overdue task' });
  await service.getConversation('conversation/id');
  await service.escalateMessage('message/id', { note: 'Please review.' });
  await service.listEscalations({ status: 'OPEN' });
  await service.replyToEscalation('escalation/id', { reply: 'Admin answer.' });

  assert.equal(calls[0].path, '/assistant/messages');
  assert.equal(calls[0].init.method, 'POST');
  assert.deepEqual(JSON.parse(calls[0].init.body), { question: 'Question?', conversationId: 'conversation/id' });
  assert.equal(calls[1].path, '/assistant/conversations?search=overdue+task');
  assert.equal(calls[2].path, '/assistant/conversations/conversation%2Fid');
  assert.equal(calls[3].path, '/assistant/messages/message%2Fid/escalate');
  assert.deepEqual(JSON.parse(calls[3].init.body), { note: 'Please review.' });
  assert.equal(calls[4].path, '/assistant/escalations?status=OPEN');
  assert.equal(calls[5].path, '/assistant/escalations/escalation%2Fid/reply');
  assert.deepEqual(JSON.parse(calls[5].init.body), { reply: 'Admin answer.' });
});
