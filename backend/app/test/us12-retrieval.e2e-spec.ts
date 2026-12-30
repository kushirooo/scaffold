import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { ScriptedAiClient } from './support/scripted-ai-client.js';
import { deleteTestExpenses } from './support/expense-cleanup.js';
import {
  CSRF,
  createUs12App,
  loginAs,
  pngBytes,
  waitFor,
  type Us12App,
} from './support/us12-app.js';

const PROJECT_NAME = 'Ospreyline Depot';
const TASK_TITLE = 'Lay gravel base';
const MILESTONE_NAME = 'Handover walkthrough';
const OUT_OF_SCOPE =
  "I can only answer from your projects and the company policies in this system, and I couldn't find this there. You can send the question to an admin.";

type SentFact = { id: string; type: string; text: string };

describe('US12 natural-language retrieval (e2e)', () => {
  let ctx: Us12App;
  let prisma: PrismaService;
  let admin: string;
  let pm: string;
  let worker: string;
  let pmId: string;
  let projectId: string;
  const scripted = new ScriptedAiClient();
  const conversationIds: string[] = [];
  const policyIds: string[] = [];
  const extraProjectIds: string[] = [];

  const http = () => request(ctx.app.getHttpServer());

  async function ask(
    cookie: string,
    question: string,
    conversationId?: string,
  ) {
    const response = await http()
      .post('/assistant/messages')
      .set('Cookie', cookie)
      .set(CSRF)
      .send({ question, conversationId })
      .expect(201);
    conversationIds.push(response.body.data.conversation.id);
    return response.body.data;
  }

  const factsOf = (index = 0) =>
    JSON.parse(scripted.chatRequests[index].user).facts as SentFact[];

  const answerJson = (answer: string, citations: string[]) => ({
    answer,
    citations,
    outOfScope: false,
  });

  async function createPolicy(title: string, body: string) {
    const response = await http()
      .post('/policies')
      .set('Cookie', admin)
      .set(CSRF)
      .send({ title, category: 'FINANCE', body, status: 'PUBLISHED' })
      .expect(201);
    policyIds.push(response.body.data.id);
  }

  beforeAll(async () => {
    ctx = await createUs12App(scripted);
    prisma = ctx.prisma;
    admin = await loginAs(ctx.app, 'admin@rafconsult.test');
    pm = await loginAs(ctx.app, 'pm@rafconsult.test');
    worker = await loginAs(ctx.app, 'worker@rafconsult.test');
    const owner = await prisma.user.findUniqueOrThrow({
      where: { email: 'pm@rafconsult.test' },
    });
    const member = await prisma.user.findUniqueOrThrow({
      where: { email: 'worker@rafconsult.test' },
    });
    pmId = owner.id;
    const project = await prisma.project.create({
      data: {
        ownerId: owner.id,
        name: PROJECT_NAME,
        description: 'US12 retrieval',
        budget: 8000,
        startDate: new Date('2024-01-01'),
        endDate: new Date('2027-01-01'),
        members: { create: { userId: member.id, role: 'MEMBER' } },
      },
    });
    projectId = project.id;
    const task = await prisma.task.create({
      data: {
        projectId,
        title: TASK_TITLE,
        dueDate: new Date('2024-04-01'),
        priority: 'HIGH',
        createdBy: owner.id,
        assigneeId: member.id,
      },
    });
    await prisma.task.create({
      data: {
        projectId,
        title: 'Dig',
        dueDate: new Date('2024-04-02'),
        priority: 'LOW',
        createdBy: owner.id,
        assigneeId: member.id,
      },
    });
    for (const name of [MILESTONE_NAME, 'Roof on'])
      await prisma.milestone.create({
        data: { projectId, name, targetDate: new Date('2024-05-01') },
      });
    // Projects with one task each, to test the scope and the title rules.
    const extra = async (
      name: string,
      taskTitle: string,
      options: { isArchived?: boolean } = {},
    ) => {
      const created = await prisma.project.create({
        data: {
          ownerId: owner.id,
          name,
          description: 'US12 retrieval',
          budget: 1000,
          startDate: new Date('2024-01-01'),
          endDate: new Date('2027-01-01'),
          isArchived: options.isArchived ?? false,
          tasks: {
            create: {
              title: taskTitle,
              dueDate: new Date('2024-04-01'),
              priority: 'LOW',
              createdBy: owner.id,
              assigneeId: member.id,
            },
          },
        },
      });
      extraProjectIds.push(created.id);
    };
    await extra('Wrenfield Annex', 'Seal basement joints');
    await extra('Larkmoor Court', 'Fix drainage channel', {
      isArchived: true,
    });
    await extra('Birchmere Hall', 'Paint external walls');
    await extra('Cedarwick Hall', 'Paint external walls');
    for (const [category, explanation] of [
      ['EXTERNAL_FACTOR', 'Gravel lorry broke down.'],
      ['RESOURCE_SHORTAGE', 'Roller was on another site.'],
      ['EXTERNAL_FACTOR', 'Rain closed the yard.'],
    ] as const)
      await prisma.projectDelayLog.create({
        data: {
          projectId,
          targetType: 'TASK',
          targetId: task.id,
          category,
          explanation,
          targetDateAtLog: new Date('2024-04-01'),
          loggedBy: owner.id,
          loggedByName: owner.fullName,
        },
      });
    await prisma.expense.create({
      data: {
        projectId,
        description: 'Gravel delivery',
        amount: 700,
        category: 'MATERIALS',
        expenseDate: new Date('2024-03-01'),
        submittedBy: owner.id,
        submittedByName: owner.fullName,
      },
    });
  });

  beforeEach(() => scripted.clear());

  afterAll(async () => {
    if (prisma) {
      await prisma.chatConversation.deleteMany({
        where: { id: { in: conversationIds } },
      });
      await prisma.policyArticle.deleteMany({
        where: { id: { in: policyIds } },
      });
      await deleteTestExpenses(prisma, { projectId });
      await prisma.attachment.deleteMany({
        where: { uploadedBy: pmId, fileName: 'receipt.png' },
      });
      await prisma.project.deleteMany({
        where: { id: { in: [projectId, ...extraProjectIds] } },
      });
    }
    await ctx?.app.close();
  });

  describe('text search joins the question words with OR', () => {
    beforeAll(async () => {
      await createPolicy(
        'Zephyr Claims Rule',
        'A zephyr claim must be submitted together with its receipt within 7 days of the purchase.',
      );
    });

    it.each([
      ['PM', () => pm],
      ['Worker', () => worker],
    ])(
      'finds the policy for a natural question from a %s',
      async (_role, cookie) => {
        scripted.queueJson(answerJson('You have 7 days.', ['F1']));
        const result = await ask(
          cookie(),
          'How many days do I have to submit a zephyr claim with its receipt?',
        );
        expect(result.answer.status).toBe('ANSWERED');
        expect(factsOf()[0]).toMatchObject({ type: 'POLICY' });
        expect(result.answer.citations).toEqual([
          expect.objectContaining({
            type: 'POLICY',
            label: 'Zephyr Claims Rule §1',
          }),
        ]);
      },
    );

    it('needs two question words, so one common word does not match', async () => {
      // "day" is in the policy, but it is the only shared word.
      const result = await ask(pm, 'Is it a sunny day in Penang?');
      expect(result.answer).toMatchObject({
        status: 'OUT_OF_SCOPE',
        source: 'RULES',
        text: OUT_OF_SCOPE,
      });
      expect(scripted.chatRequests).toHaveLength(0);
    });

    it.each([
      ['PM', 'What time is it?'],
      ['Worker', 'What is 1 + 2?'],
      ['PM', 'What is 2 + 5?'],
    ])(
      'gives a %s no passage for a question with no usable word: %s',
      async (role, question) => {
        const result = await ask(role === 'PM' ? pm : worker, question);
        expect(result.answer).toMatchObject({
          status: 'OUT_OF_SCOPE',
          source: 'RULES',
          model: null,
        });
        expect(scripted.chatRequests).toHaveLength(0);
      },
    );

    it('still matches a question with only one searchable word', async () => {
      scripted.queueJson(answerJson('See the policy.', ['F1']));
      const result = await ask(worker, 'Zephyr?');
      expect(result.answer.status).toBe('ANSWERED');
      expect(factsOf()[0].type).toBe('POLICY');
    });

    it.each([
      ['PM', 'What is the weather in Kuala Lumpur tomorrow?'],
      ['Worker', 'Give me a recipe for nasi lemak.'],
      ['PM', 'Who won the football match last night?'],
      ['Worker', 'Write a Python function that reverses a string.'],
      ['PM', 'What is the capital of France?'],
      ['Worker', 'Tell me a joke about cats and recommend a good movie.'],
    ])(
      'refuses the off-topic question from a %s with no model call: %s',
      async (role, question) => {
        const result = await ask(role === 'PM' ? pm : worker, question);
        expect(result.answer).toMatchObject({
          status: 'OUT_OF_SCOPE',
          source: 'RULES',
          model: null,
          text: OUT_OF_SCOPE,
        });
        expect(scripted.chatRequests).toHaveLength(0);
      },
    );
  });

  describe('receipt passages', () => {
    let attachmentId: string;

    beforeAll(async () => {
      const expense = await prisma.expense.create({
        data: {
          projectId,
          description: 'Copper pipes',
          amount: 180,
          category: 'MATERIALS',
          expenseDate: new Date('2026-12-10'),
          submittedBy: pmId,
          submittedByName: 'PM',
        },
      });
      scripted.queueOcr(
        'Quillon Hardware receipt. Copper pipe 15mm x 6 and solder. Total 180.00.',
      );
      await http()
        .post(`/expenses/${expense.id}/receipt`)
        .set('Cookie', pm)
        .set(CSRF)
        .attach('file', pngBytes(301), 'receipt.png')
        .expect(200);
      const row = await prisma.expense.findUniqueOrThrow({
        where: { id: expense.id },
        select: { receiptId: true },
      });
      attachmentId = row.receiptId as string;
      await waitFor(async () => {
        const file = await prisma.attachment.findUnique({
          where: { id: attachmentId },
          select: { readStatus: true },
        });
        return file?.readStatus === 'DONE' ? true : null;
      });
    });

    const question =
      'What items were bought on the Quillon Hardware receipt, and what was the total?';

    it('finds the receipt for the PM who owns the project', async () => {
      scripted.queueJson(
        answerJson('Copper pipe 15mm x 6 and solder.', ['F1']),
      );
      const result = await ask(pm, question);
      expect(result.answer.status).toBe('ANSWERED');
      expect(factsOf()[0].type).toBe('RECEIPT');
      expect(result.answer.citations[0]).toMatchObject({
        type: 'RECEIPT',
        attachmentId,
        projectId,
      });
    });

    it('never gives the receipt, a budget or an expense to a Worker', async () => {
      scripted.queueJson({ answer: '', citations: [], outOfScope: true });
      const result = await ask(worker, question);
      expect(result.answer.status).toBe('OUT_OF_SCOPE');
      expect(scripted.chatRequests).toHaveLength(1);
      for (const call of scripted.chatRequests) {
        const types = (JSON.parse(call.user).facts as SentFact[]).map(
          (fact) => fact.type,
        );
        expect(types).not.toContain('RECEIPT');
        expect(types).not.toContain('BUDGET');
        expect(types).not.toContain('EXPENSE');
        expect(JSON.stringify(JSON.parse(call.user).facts)).not.toMatch(
          /Quillon|solder/,
        );
      }
    });
  });

  describe('a task or milestone name finds its project', () => {
    const typesOf = () => factsOf().map((fact) => fact.type);

    it('loads the delay entries for a PM who names only the task', async () => {
      scripted.queueJson(answerJson('Gravel lorry broke down.', ['F1', 'F3']));
      const result = await ask(
        pm,
        `What delays were logged for the task ${TASK_TITLE.toUpperCase()}?`,
      );
      expect(result.answer.status).toBe('ANSWERED');
      const facts = factsOf();
      expect(facts.filter((f) => f.type === 'DELAY_LOG')).toHaveLength(3);
      expect(typesOf()).toEqual(
        expect.arrayContaining(['PROJECT', 'TASK', 'MILESTONE', 'BUDGET']),
      );
      expect(typesOf()).toContain('EXPENSE');
    });

    it('gives a Worker the same details, but never money', async () => {
      scripted.queueJson(answerJson('Gravel lorry broke down.', ['F1', 'F3']));
      const result = await ask(
        worker,
        `What delays were logged for the task ${TASK_TITLE}?`,
      );
      expect(result.answer.status).toBe('ANSWERED');
      expect(typesOf().filter((t) => t === 'DELAY_LOG')).toHaveLength(3);
      expect(typesOf()).not.toContain('BUDGET');
      expect(typesOf()).not.toContain('EXPENSE');
      expect(JSON.stringify(factsOf())).not.toMatch(/RM\s*\d/);
    });

    it('matches a milestone name without any topic word', async () => {
      scripted.queueJson(answerJson('It is a milestone.', ['F1']));
      const result = await ask(pm, `Is ${MILESTONE_NAME} on track?`);
      expect(result.answer.status).toBe('ANSWERED');
      expect(typesOf()).toContain('MILESTONE');
      expect(typesOf()).toContain('DELAY_LOG');
    });

    it('ignores a short or generic title', async () => {
      const result = await ask(pm, 'Tell me about Dig');
      expect(result.answer).toMatchObject({
        status: 'OUT_OF_SCOPE',
        source: 'RULES',
      });
      expect(scripted.chatRequests).toHaveLength(0);
    });

    it('does not let a generic milestone title pull in a project', async () => {
      // The project has a milestone "Roof on" (7 letters).
      const result = await ask(
        pm,
        'Can I put solar panels on the roof on my house?',
      );
      expect(result.answer).toMatchObject({
        status: 'OUT_OF_SCOPE',
        source: 'RULES',
      });
      expect(scripted.chatRequests).toHaveLength(0);
    });

    it('matches a unique title of a project the PM owns', async () => {
      scripted.queueJson(answerJson('See the project.', ['F1']));
      const result = await ask(pm, 'Tell me about Seal basement joints');
      expect(result.answer.status).toBe('ANSWERED');
      expect(factsOf()[0].text).toContain('Wrenfield Annex');
    });

    it('gives a Worker nothing for a task of a project they are not in', async () => {
      const result = await ask(worker, 'Tell me about Seal basement joints');
      expect(result.answer).toMatchObject({
        status: 'OUT_OF_SCOPE',
        source: 'RULES',
      });
      expect(scripted.chatRequests).toHaveLength(0);
    });

    it('gives a PM nothing for a task of an archived project', async () => {
      const result = await ask(pm, 'Tell me about Fix drainage channel');
      expect(result.answer.status).toBe('OUT_OF_SCOPE');
      expect(scripted.chatRequests).toHaveLength(0);
    });

    it('needs a topic word when the title is in two projects, then takes the newest', async () => {
      const none = await ask(pm, 'Tell me about Paint external walls');
      expect(none.answer.status).toBe('OUT_OF_SCOPE');
      expect(scripted.chatRequests).toHaveLength(0);

      scripted.queueJson(answerJson('See the task.', ['F1']));
      const result = await ask(pm, 'Is the task Paint external walls overdue?');
      expect(result.answer.status).toBe('ANSWERED');
      const text = JSON.stringify(factsOf());
      expect(text).toContain('Cedarwick Hall');
      expect(text).not.toContain('Birchmere Hall');
    });

    it('needs the full title, not one word of it', async () => {
      const result = await ask(pm, 'Tell me about gravel');
      expect(result.answer.status).toBe('OUT_OF_SCOPE');
      expect(scripted.chatRequests).toHaveLength(0);
    });
  });

  describe('delay counts (an INVALID_OUTPUT seen in the live evaluation)', () => {
    const question = `Delays logged in ${PROJECT_NAME}`;

    it('states the number of delay entries in the project fact', async () => {
      scripted.queueJson(answerJson('3 delay entries were logged.', ['F2']));
      const result = await ask(pm, question);
      expect(factsOf()[1]).toMatchObject({
        type: 'PROJECT',
        text: expect.stringContaining('delay entries logged: 3.'),
      });
      // The member names stay whole in the overview fact.
      expect(factsOf()[0].text).toContain('Members:');
      expect(scripted.chatRequests).toHaveLength(1);
      expect(result.answer).toMatchObject({
        status: 'ANSWERED',
        citations: [expect.objectContaining({ type: 'PROJECT' })],
      });
    });

    it('still rejects a count that no cited fact states', async () => {
      // The model counted the delays itself and cited facts with no such count.
      const reply = answerJson('3 delay entries were logged.', ['F1']);
      scripted.queueJson(reply).queueJson(reply);
      const result = await ask(pm, question);
      expect(scripted.chatRequests).toHaveLength(2);
      expect(result.answer.status).toBe('UNAVAILABLE');
    });

    it('asks the model not to count records itself', async () => {
      scripted.queueJson(answerJson('See the project.', ['F1']));
      await ask(pm, question);
      expect(scripted.chatRequests[0].system).toContain(
        'Never count records yourself',
      );
    });

    it('provides pre-computed undone task counts for a project question', async () => {
      scripted.queueJson(answerJson('There are 2 undone tasks.', ['F2']));
      const result = await ask(
        pm,
        `How many task are undone for ${PROJECT_NAME}?`,
      );
      expect(result.answer.status).toBe('ANSWERED');
      expect(factsOf()[1]).toMatchObject({
        type: 'PROJECT',
        text: expect.stringContaining('tasks 2 total, 2 undone'),
      });
    });

    it('answers multi-turn health follow-ups with SYSTEM_GUIDE and still refuses off-topic turns', async () => {
      scripted.queueJson(
        answerJson(`${PROJECT_NAME} is active and on track (Red).`, ['F1']),
      );
      const first = await ask(pm, `What is happening on ${PROJECT_NAME}?`);
      expect(first.answer.status).toBe('ANSWERED');

      scripted.clear();
      scripted.queueJson(
        answerJson(
          'Green health means no overdue tasks or milestones and none due within 3 days.',
          ['F1'],
        ),
      );
      const second = await ask(
        pm,
        'What does green health mean?',
        first.conversation.id,
      );
      expect(second.answer.status).toBe('ANSWERED');
      expect(
        factsOf().some((fact) => fact.type === 'SYSTEM_GUIDE'),
      ).toBe(true);
      expect(second.answer.citations).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            type: 'SYSTEM_GUIDE',
            label: 'System guide · Project health',
          }),
        ]),
      );

      scripted.clear();
      const offTopic = await ask(
        pm,
        'What is the capital of France?',
        first.conversation.id,
      );
      expect(offTopic.answer).toMatchObject({
        status: 'OUT_OF_SCOPE',
        source: 'RULES',
      });
      expect(scripted.chatRequests).toHaveLength(0);
    });
  });
});
