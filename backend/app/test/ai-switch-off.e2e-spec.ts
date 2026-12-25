import request from 'supertest';
import { FileReaderService } from '../src/assistant/file-reader.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { deleteTestExpenses } from './support/expense-cleanup.js';
import { ScriptedAiClient } from './support/scripted-ai-client.js';
import {
  CSRF,
  createUs12App,
  loginAs,
  pngBytes,
  waitFor,
  type Us12App,
} from './support/us12-app.js';

const PROJECT_NAME = 'Switchfeather Depot';
const UNAVAILABLE =
  "The assistant can't answer right now. Try again later, or send the question to an admin.";
const NOT_SET_UP = "The assistant isn't set up yet.";

describe('Features with the key set and the Admin switch off (e2e)', () => {
  let ctx: Us12App;
  let prisma: PrismaService;
  let admin: string;
  let pm: string;
  let projectId: string;
  const scripted = new ScriptedAiClient();
  const conversationIds: string[] = [];
  const policyIds: string[] = [];

  const http = () => request(ctx.app.getHttpServer());
  const setSwitch = (enabled: boolean) =>
    http()
      .patch('/ai/settings')
      .set('Cookie', admin)
      .set(CSRF)
      .send({ enabled })
      .expect(200);
  const logRows = () => prisma.aiRequestLog.count();

  beforeAll(async () => {
    ctx = await createUs12App(scripted);
    prisma = ctx.prisma;
    admin = await loginAs(ctx.app, 'admin@rafconsult.test');
    pm = await loginAs(ctx.app, 'pm@rafconsult.test');
    const owner = await prisma.user.findUniqueOrThrow({
      where: { email: 'pm@rafconsult.test' },
    });
    await prisma.project.deleteMany({ where: { name: PROJECT_NAME } });
    const project = await prisma.project.create({
      data: {
        ownerId: owner.id,
        name: PROJECT_NAME,
        description: 'AI switch off coverage',
        budget: 5000,
        startDate: new Date('2024-01-01'),
        endDate: new Date('2027-01-01'),
      },
    });
    projectId = project.id;
    await prisma.task.create({
      data: {
        projectId,
        title: 'Pour slab',
        dueDate: new Date('2024-04-01'),
        priority: 'HIGH',
        createdBy: owner.id,
        assigneeId: owner.id,
      },
    });
    await setSwitch(false);
  });

  beforeEach(() => scripted.clear());

  afterAll(async () => {
    if (prisma) {
      await prisma.aiSettings.deleteMany();
      await prisma.chatConversation.deleteMany({
        where: { id: { in: conversationIds } },
      });
      await prisma.policyArticle.deleteMany({
        where: { id: { in: policyIds } },
      });
      await prisma.aiSummary.deleteMany({ where: { projectId } });
      await deleteTestExpenses(prisma, { projectId });
      await prisma.project.deleteMany({ where: { id: projectId } });
    }
    await ctx?.app.close();
  });

  it('answers the assistant as UNAVAILABLE, not "not set up", with no call', async () => {
    scripted.queueJson({ answer: 'Never used.', citations: ['F1'] });
    const before = await logRows();
    const response = await http()
      .post('/assistant/messages')
      .set('Cookie', pm)
      .set(CSRF)
      .send({ question: `What is happening on ${PROJECT_NAME}?` })
      .expect(201);
    conversationIds.push(response.body.data.conversation.id);

    expect(response.body.data.answer).toMatchObject({
      status: 'UNAVAILABLE',
      text: UNAVAILABLE,
      source: 'RULES',
      model: null,
      citations: [],
    });
    expect(response.body.data.answer.text).not.toContain(NOT_SET_UP);
    expect(scripted.chatRequests).toHaveLength(0);
    expect(await logRows()).toBe(before);
  });

  it('makes a summary from the rules with no call', async () => {
    scripted.queueJson({ bullets: [] });
    const before = await logRows();
    const response = await http()
      .post(`/projects/${projectId}/ai-summaries`)
      .set('Cookie', pm)
      .set(CSRF)
      .send({})
      .expect(201);

    expect(response.body.data.source).toBe('RULES');
    expect(scripted.chatRequests).toHaveLength(0);
    expect(await logRows()).toBe(before);
  });

  it('marks a new policy image SKIPPED with no OCR call, and the 02:30 job loads nothing', async () => {
    scripted.queueOcr('Never read.');
    const created = await http()
      .post('/policies')
      .set('Cookie', admin)
      .set(CSRF)
      .send({
        title: 'Switch Off Policy',
        category: 'HR',
        body: 'Rules.',
        status: 'PUBLISHED',
      })
      .expect(201);
    policyIds.push(created.body.data.id);
    const uploaded = await http()
      .post(`/policies/${created.body.data.id}/images`)
      .set('Cookie', admin)
      .set(CSRF)
      .attach('file', pngBytes(9301), 'off.png')
      .expect(201);
    const id = uploaded.body.data.id as string;
    await waitFor(async () => {
      const row = await prisma.attachment.findUnique({ where: { id } });
      return row?.readStatus === 'SKIPPED';
    });

    const findMany = vi.spyOn(prisma.attachment, 'findMany');
    const queryRaw = vi.spyOn(prisma, '$queryRaw');
    expect(await ctx.app.get(FileReaderService).readPending()).toBe(0);
    expect(findMany).not.toHaveBeenCalled();
    expect(queryRaw).not.toHaveBeenCalled();
    findMany.mockRestore();
    queryRaw.mockRestore();

    expect(scripted.ocrRequests).toHaveLength(0);
    expect(scripted.chatRequests).toHaveLength(0);
    expect(
      (await prisma.attachment.findUniqueOrThrow({ where: { id } })).readStatus,
    ).toBe('SKIPPED');
  });

  it('answers with the model again once the switch is back on', async () => {
    await setSwitch(true);
    scripted.queueJson({
      answer: 'The project runs from 2024-01-01.',
      citations: ['F1'],
      outOfScope: false,
    });
    const response = await http()
      .post('/assistant/messages')
      .set('Cookie', pm)
      .set(CSRF)
      .send({ question: `What is happening on ${PROJECT_NAME}?` })
      .expect(201);
    conversationIds.push(response.body.data.conversation.id);

    expect(scripted.chatRequests).toHaveLength(1);
  });
});
