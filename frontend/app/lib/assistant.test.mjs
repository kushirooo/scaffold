import test from 'node:test';
import assert from 'node:assert/strict';
import {
  askMockAssistant,
  escalateMockAssistantAnswer,
  getMockAssistantService,
  getMockAssistantConversation,
  listMockAssistantConversations,
  listMockAssistantEscalations,
  replyMockAssistantEscalation,
} from '../services/assistantMockService.ts';
import {
  MAX_ASSISTANT_QUESTION_LENGTH,
} from '../types/assistant.ts';

test('PM mock response is canned RULES content with PM citations', async () => {
  const response = await askMockAssistant(
    'What is the budget and expense status?',
    'PROJECT_MANAGER',
    undefined,
    0,
  );

  assert.equal(response.answer.status, 'ANSWERED');
  assert.equal(response.answer.source, 'RULES');
  assert.equal(response.answer.model, null);
  assert.ok(response.answer.citations.some((citation) => citation.type === 'BUDGET'));
  assert.ok(response.answer.citations.some((citation) => citation.type === 'EXPENSE'));
  assert.ok(response.answer.citations.some((citation) => citation.type === 'RECEIPT'));
});

test('Worker mock responses contain no budget, expense or receipt information', async () => {
  const response = await askMockAssistant(
    'What is still needed for the site inspection?',
    'WORKER',
    undefined,
    0,
  );
  const answerData = JSON.stringify({ text: response.answer.text, citations: response.answer.citations });

  assert.equal(response.answer.status, 'ANSWERED');
  assert.ok(response.answer.citations.every((citation) =>
    ['TASK', 'DELAY_LOG', 'POLICY'].includes(citation.type),
  ));
  assert.doesNotMatch(answerData, /budget|expense|receipt|spending/i);
});

test('mock greetings receive a friendly greeting without unrelated citations', async () => {
  for (const greeting of ['Hello', 'Hi', 'Hey', 'Good morning', 'Good afternoon']) {
    const result = await askMockAssistant(greeting, 'PROJECT_MANAGER', undefined, 0);
    assert.equal(result.answer.status, 'ANSWERED');
    assert.match(result.answer.text, /hello|hi|good/i);
    assert.deepEqual(result.answer.citations, []);
  }
});

test('mock answer categories return relevant sample content and citations', async () => {
  const cases = [
    ['What tasks are in progress?', 'task', ['TASK']],
    ['How are milestones progressing?', 'milestone', ['MILESTONE']],
    ['What is the budget and expense status?', 'expense', ['BUDGET', 'EXPENSE', 'RECEIPT']],
    ['Are there project delays?', 'delay', ['DELAY_LOG']],
    ['What does the safety policy say?', 'policy', ['POLICY']],
    ['Give me a project overview.', 'project', ['TASK', 'MILESTONE', 'DELAY_LOG']],
  ];
  for (const [question, expectedText, expectedTypes] of cases) {
    const result = await askMockAssistant(question, 'PROJECT_MANAGER', undefined, 0);
    assert.equal(result.answer.status, 'ANSWERED');
    assert.match(result.answer.text.toLowerCase(), new RegExp(expectedText));
    for (const type of expectedTypes) assert.ok(result.answer.citations.some((item) => item.type === type), `expected ${type} citation for ${question}`);
  }
});

test('unsupported questions are OUT_OF_SCOPE and Worker category answers remain financially safe', async () => {
  const unsupported = await askMockAssistant('Can you recommend a movie?', 'WORKER', undefined, 0);
  assert.equal(unsupported.answer.status, 'OUT_OF_SCOPE');
  assert.deepEqual(unsupported.answer.citations, []);
  for (const question of ['What tasks are in progress?', 'Any project delays?', 'What does the safety policy say?', 'Give me a project overview?']) {
    const result = await askMockAssistant(question, 'WORKER', undefined, 0);
    assert.equal(result.answer.status, 'ANSWERED');
    assert.doesNotMatch(JSON.stringify({ text: result.answer.text, citations: result.answer.citations }), /budget|expense|receipt|spending/i);
  }
  const financial = await askMockAssistant('What is the project budget?', 'WORKER', undefined, 0);
  assert.equal(financial.answer.status, 'OUT_OF_SCOPE');
  assert.deepEqual(financial.answer.citations, []);
});

test('mock assistant represents out-of-scope, disabled and unavailable states', async () => {
  const questions = [
    ['What is the weather today?', 'OUT_OF_SCOPE'],
    ['Is AI enabled?', 'AI_DISABLED'],
    ['The assistant is unavailable right now.', 'UNAVAILABLE'],
  ];

  for (const [question, expectedStatus] of questions) {
    const response = await askMockAssistant(question, 'WORKER', undefined, 0);
    assert.equal(response.answer.status, expectedStatus);
    assert.equal(response.answer.source, null);
    assert.deepEqual(response.answer.citations, []);
  }
});

test('mock assistant enforces a non-empty question up to 1,000 characters', async () => {
  const accepted = await askMockAssistant(
    'x'.repeat(MAX_ASSISTANT_QUESTION_LENGTH),
    'WORKER',
    undefined,
    0,
  );
  assert.equal(accepted.question.text.length, 1000);

  await assert.rejects(
    askMockAssistant('x'.repeat(MAX_ASSISTANT_QUESTION_LENGTH + 1), 'WORKER', undefined, 0),
    /1,000 characters or fewer/,
  );
  await assert.rejects(askMockAssistant('   ', 'WORKER', undefined, 0), /Enter a question/);
});

test('conversation history is role scoped, newest first, and supports message search excerpts', async () => {
  const longQuestion = `Start this question. ${'ordinary detail '.repeat(15)}latebodymarker ${'activity detail '.repeat(8)}`;
  const created = await askMockAssistant(longQuestion, 'PROJECT_MANAGER', undefined, 0);
  const results = await listMockAssistantConversations('PROJECT_MANAGER', 'latebodymarker');

  assert.equal(results[0].id, created.conversation.id);
  assert.ok(results[0].matchedText.includes('latebodymarker'));
  assert.ok(results[0].matchedText.length <= 160);
  assert.ok(results.every((item) => item.id !== undefined));
  assert.deepEqual(await listMockAssistantConversations('WORKER', 'latebodymarker'), []);

  const reopened = await getMockAssistantConversation('PROJECT_MANAGER', created.conversation.id);
  assert.deepEqual(reopened.messages.map((message) => message.role), ['USER', 'ASSISTANT']);
  assert.ok(Date.parse(reopened.messages[0].createdAt) <= Date.parse(reopened.messages[1].createdAt));
  await assert.rejects(getMockAssistantConversation('WORKER', created.conversation.id), /Conversation not found/);
});

test('conversation search enforces the contract 2 to 100 character range', async () => {
  await assert.rejects(listMockAssistantConversations('WORKER', 'x'), /2 and 100 characters/);
  await assert.rejects(listMockAssistantConversations('WORKER', 'x'.repeat(101)), /2 and 100 characters/);
  const matches = await listMockAssistantConversations('WORKER', 'inspection');
  assert.ok(matches.some((item) => item.title === 'Prepare the access route for inspection'));
});

test('PM and Worker can escalate their own assistant answers with an optional 500 character note', async () => {
  const response = await askMockAssistant('Please explain this sample decision.', 'PROJECT_MANAGER', undefined, 0);
  const escalation = await escalateMockAssistantAnswer(response.answer.id, 'PROJECT_MANAGER', { note: 'Please check this.' }, 0);
  assert.equal(escalation.status, 'OPEN');
  assert.equal(escalation.note, 'Please check this.');
  assert.equal(escalation.question, response.question.text);
  assert.equal(escalation.answer, response.answer.text);

  const workerResponse = await askMockAssistant('Please clarify the inspection step.', 'WORKER', undefined, 0);
  const workerEscalation = await escalateMockAssistantAnswer(workerResponse.answer.id, 'WORKER', { note: 'x'.repeat(500) }, 0);
  assert.equal(workerEscalation.askedBy.role, 'WORKER');
  await assert.rejects(
    escalateMockAssistantAnswer(response.answer.id, 'PROJECT_MANAGER', { note: 'x'.repeat(501) }, 0),
    (error) => error.code === 'VALIDATION_FAILED',
  );
});

test('escalation ownership, duplicate submissions and Admin-only listing are enforced', async () => {
  const response = await askMockAssistant('Check this own answer for support.', 'PROJECT_MANAGER', undefined, 0);
  const own = await escalateMockAssistantAnswer(response.answer.id, 'PROJECT_MANAGER', {}, 0);
  await assert.rejects(
    escalateMockAssistantAnswer(response.answer.id, 'WORKER', {}, 0),
    (error) => error.code === 'NOT_FOUND',
  );
  await assert.rejects(
    escalateMockAssistantAnswer(response.answer.id, 'PROJECT_MANAGER', {}, 0),
    (error) => error.code === 'ALREADY_ESCALATED' && error.status === 409,
  );
  const visible = await listMockAssistantEscalations('ADMIN', { status: 'OPEN' });
  assert.ok(visible.some((item) => item.id === own.id));
  await assert.rejects(listMockAssistantEscalations('WORKER'), (error) => error.code === 'FORBIDDEN');
  assert.throws(() => getMockAssistantService('ADMIN').getConversation(response.conversation.id), /Only Project Managers and Workers/);
});

test('Admin reply closes an escalation and appears as an ADMIN message in the user conversation', async () => {
  const response = await askMockAssistant('How should I proceed with the sample task?', 'WORKER', undefined, 0);
  const escalation = await escalateMockAssistantAnswer(response.answer.id, 'WORKER', {}, 0);
  const answered = await replyMockAssistantEscalation(escalation.id, { reply: 'Please follow the published Site Safety Policy.' }, 'ADMIN', 0);
  assert.equal(answered.status, 'ANSWERED');
  assert.equal(answered.reply, 'Please follow the published Site Safety Policy.');
  assert.equal((await listMockAssistantEscalations('ADMIN', { status: 'OPEN' })).some((item) => item.id === escalation.id), false);
  assert.equal((await listMockAssistantEscalations('ADMIN', { status: 'ANSWERED' })).some((item) => item.id === escalation.id), true);
  const conversation = await getMockAssistantConversation('WORKER', response.conversation.id);
  assert.equal(conversation.messages.at(-1).role, 'ADMIN');
  assert.equal(conversation.messages.at(-1).text, answered.reply);
  assert.deepEqual(conversation.messages.find((message) => message.id === response.answer.id).escalation, { id: escalation.id, status: 'ANSWERED' });
  await assert.rejects(replyMockAssistantEscalation(escalation.id, { reply: 'Second reply' }, 'ADMIN', 0), (error) => error.code === 'ESCALATION_CLOSED' && error.status === 409);
  await assert.rejects(replyMockAssistantEscalation(escalation.id, { reply: 'x'.repeat(2001) }, 'ADMIN', 0), (error) => error.code === 'VALIDATION_FAILED');
});
