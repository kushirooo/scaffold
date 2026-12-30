import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AI_CLIENT } from '../src/ai/ai-client.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { ACCESS_TOKEN_COOKIE } from '../src/auth/auth.types.js';
import { CSRF_HEADER } from '../src/auth/guards/csrf.guard.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { EMAIL_SENDER } from '../src/email/email-sender.js';
import type { MemoryEmailSender } from '../src/email/senders/memory-email.sender.js';
import { ScriptedAiClient } from './support/scripted-ai-client.js';

const CSRF = { [CSRF_HEADER]: '1' };

describe('US12 authorized Admin reply retrieval', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let pmCookie: string;
  let workerCookie: string;
  let adminCookie: string;
  const scripted = new ScriptedAiClient();
  const conversationIds: string[] = [];

  async function login(email: string): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .set(CSRF)
      .send({ email, password: process.env.SEED_PASSWORD })
      .expect(200);
    const raw = response.headers['set-cookie'];
    const cookies = Array.isArray(raw) ? raw : raw ? [raw] : [];
    const token = cookies.find((cookie) =>
      cookie.startsWith(`${ACCESS_TOKEN_COOKIE}=`),
    );
    if (!token) throw new Error('Login did not set the access cookie');
    return token.split(';', 1)[0];
  }

  async function ask(
    cookie: string,
    question: string,
    conversationId?: string,
  ) {
    const response = await request(app.getHttpServer())
      .post('/assistant/messages')
      .set('Cookie', cookie)
      .set(CSRF)
      .send({ question, conversationId })
      .expect(201);
    conversationIds.push(response.body.data.conversation.id);
    return response.body.data;
  }

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(AI_CLIENT)
      .useValue(scripted)
      .compile();
    app = moduleFixture.createNestApplication<INestApplication<App>>();
    prisma = moduleFixture.get(PrismaService);
    configureApp(app, moduleFixture.get(ConfigService));
    await app.init();
    pmCookie = await login('pm@rafconsult.test');
    workerCookie = await login('worker@rafconsult.test');
    adminCookie = await login('admin@rafconsult.test');
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.chatConversation.deleteMany({
        where: { id: { in: conversationIds } },
      });
    }
    await app?.close();
  });

  it('keeps the exact escalated question in a conversation with multiple turns', async () => {
    const sender = app.get<MemoryEmailSender>(EMAIL_SENDER);
    sender.clear();
    const first = await ask(workerCookie, 'Cedargate orientation');
    const second = await ask(
      workerCookie,
      'Greenfield entry hours',
      first.conversation.id,
    );
    // Force the transaction timestamp tie even if the client generated separate timestamps.
    await prisma.chatMessage.updateMany({
      where: { id: { in: [second.question.id, second.answer.id] } },
      data: { createdAt: new Date(Date.now() + 1000) },
    });
    const url = `/assistant/messages/${second.answer.id}/escalate`;
    await request(app.getHttpServer())
      .post(url)
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({})
      .expect(404);
    const response = await request(app.getHttpServer())
      .post(url)
      .set('Cookie', workerCookie)
      .set(CSRF)
      .send({ note: 'Please confirm.' })
      .expect(201);
    expect(response.body.data.question).toBe(second.question.text);
    expect(sender.messages).toHaveLength(1);
    expect(sender.messages[0]).toMatchObject({
      subject: '[MARS] Assistant question escalated',
      text: 'A question is waiting in the Escalations inbox.',
      html: '<p>A question is waiting in the Escalations inbox.</p>',
    });
    const inbox = await request(app.getHttpServer())
      .get('/assistant/escalations')
      .set('Cookie', adminCookie)
      .expect(200);
    expect(inbox.body.data).toContainEqual(
      expect.objectContaining({
        messageId: second.answer.id,
        question: second.question.text,
        note: 'Please confirm.',
      }),
    );
    expect(JSON.stringify(inbox.body.data)).not.toContain(first.question.text);
    await request(app.getHttpServer())
      .post(url)
      .set('Cookie', workerCookie)
      .set(CSRF)
      .send({})
      .expect(409);
    expect(sender.messages).toHaveLength(1);
    await request(app.getHttpServer())
      .get('/assistant/escalations')
      .set('Cookie', pmCookie)
      .expect(403);
    await request(app.getHttpServer())
      .get('/assistant/escalations')
      .set('Cookie', workerCookie)
      .expect(403);
  });

  it('keeps an escalation if the email transport fails', async () => {
    const message = await ask(pmCookie, 'Moonbeam certification');
    const spy = vi
      .spyOn(app.get<MemoryEmailSender>(EMAIL_SENDER), 'send')
      .mockRejectedValueOnce(new Error('offline'));
    try {
      const response = await request(app.getHttpServer())
        .post(`/assistant/messages/${message.answer.id}/escalate`)
        .set('Cookie', pmCookie)
        .set(CSRF)
        .send({})
        .expect(201);
      expect(response.body.data).toMatchObject({
        status: 'OPEN',
        question: message.question.text,
      });
      expect(spy).toHaveBeenCalledOnce();
    } finally {
      spy.mockRestore();
    }
  });

  it.each([
    {
      role: 'PM',
      question: 'Coppergate induction',
      reply: 'Coppergate induction requires a supervisor.',
    },
    {
      role: 'Worker',
      question: 'Silvergrove briefing',
      reply: 'Silvergrove briefing requires a helmet.',
    },
  ])(
    'uses a $role’s own prior Admin reply and hides it from other users',
    async ({ role, question, reply }) => {
      scripted.clear();
      const ownerCookie = role === 'PM' ? pmCookie : workerCookie;
      const otherCookie = role === 'PM' ? workerCookie : pmCookie;

      const prior = await ask(ownerCookie, question);
      expect(prior.answer.status).toBe('OUT_OF_SCOPE');
      const escalation = await request(app.getHttpServer())
        .post(`/assistant/messages/${prior.answer.id}/escalate`)
        .set('Cookie', ownerCookie)
        .set(CSRF)
        .send({})
        .expect(201);
      await request(app.getHttpServer())
        .post(`/assistant/escalations/${escalation.body.data.id}/reply`)
        .set('Cookie', adminCookie)
        .set(CSRF)
        .send({ reply })
        .expect(200);
      const history = await request(app.getHttpServer())
        .get('/assistant/conversations')
        .query({ search: reply })
        .set('Cookie', ownerCookie)
        .expect(200);
      expect(history.body.data).toContainEqual(
        expect.objectContaining({
          id: prior.conversation.id,
          matchedText: reply,
          escalationStatus: 'ANSWERED',
        }),
      );
      await request(app.getHttpServer())
        .post(`/assistant/escalations/${escalation.body.data.id}/reply`)
        .set('Cookie', adminCookie)
        .set(CSRF)
        .send({ reply })
        .expect(409);

      const other = await ask(otherCookie, question);
      expect(other.answer.status).toBe('OUT_OF_SCOPE');
      expect(other.answer.citations).toEqual([]);
      expect(scripted.chatRequests).toHaveLength(0);

      scripted.queueJson({
        answer: reply,
        citations: ['F1'],
        outOfScope: false,
      });
      const current = await ask(ownerCookie, question);
      expect(current.conversation.id).not.toBe(prior.conversation.id);
      expect(current.answer.status).toBe('ANSWERED');
      expect(current.answer.text).toBe(reply);
      expect(current.answer.citations).toEqual([
        expect.objectContaining({
          type: 'ADMIN_REPLY',
          id: prior.conversation.id,
        }),
      ]);
      expect(scripted.chatRequests).toHaveLength(1);
      const data = JSON.parse(scripted.chatRequests[0].user);
      expect(data.facts).toEqual([
        { id: 'F1', type: 'ADMIN_REPLY', text: `Admin reply: ${reply}` },
      ]);
      expect(data.history).toEqual([]);

      await request(app.getHttpServer())
        .get(`/assistant/conversations/${prior.conversation.id}`)
        .set('Cookie', ownerCookie)
        .expect(200);
      await request(app.getHttpServer())
        .get(`/assistant/conversations/${prior.conversation.id}`)
        .set('Cookie', otherCookie)
        .expect(404);
    },
  );

  it('excludes financial admin replies from worker search and model history', async () => {
    scripted.clear();
    const prior = await ask(workerCookie, 'Rosewood directions');
    const escalation = await request(app.getHttpServer())
      .post(`/assistant/messages/${prior.answer.id}/escalate`)
      .set('Cookie', workerCookie)
      .set(CSRF)
      .send({})
      .expect(201);
    await request(app.getHttpServer())
      .post(`/assistant/escalations/${escalation.body.data.id}/reply`)
      .set('Cookie', adminCookie)
      .set(CSRF)
      .send({ reply: 'Rosewood directions cost RM 125.' })
      .expect(200);
    expect((await ask(workerCookie, 'Rosewood directions')).answer.status).toBe(
      'OUT_OF_SCOPE',
    );
    expect(scripted.chatRequests).toHaveLength(0);
    const worker = await prisma.user.findUniqueOrThrow({
      where: { email: 'worker@rafconsult.test' },
    });
    await prisma.chatMessage.create({
      data: {
        conversationId: prior.conversation.id,
        role: 'ADMIN',
        text: 'Bluegate needs a helmet.',
      },
    });
    scripted.queueJson({
      answer: 'Bluegate needs a helmet.',
      citations: ['F1'],
      outOfScope: false,
    });
    const result = await ask(
      workerCookie,
      'Bluegate helmet',
      prior.conversation.id,
    );
    expect(result.answer.status).toBe('ANSWERED');
    expect(scripted.chatRequests[0].user).not.toContain('RM 125');
    expect(scripted.chatRequests[0].user).not.toContain(worker.id);
  });

  it('ranks published policy passages and excludes drafts', async () => {
    scripted.clear();
    const policyIds: string[] = [];
    const question = 'Maplecrest orientation';
    const publishedText =
      'Maplecrest orientation requires protective footwear.';
    try {
      for (const status of ['PUBLISHED', 'DRAFT']) {
        const response = await request(app.getHttpServer())
          .post('/policies')
          .set('Cookie', adminCookie)
          .set(CSRF)
          .send({
            title: `Maplecrest ${status}`,
            category: 'SAFETY',
            body:
              status === 'PUBLISHED'
                ? publishedText
                : 'Maplecrest orientation requires a private draft checklist.',
            status,
          })
          .expect(201);
        policyIds.push(response.body.data.id);
      }
      scripted.queueJson({
        answer: publishedText,
        citations: ['F1'],
        outOfScope: false,
      });
      const current = await ask(workerCookie, question);
      expect(current.answer.status).toBe('ANSWERED');
      expect(current.answer.citations).toEqual([
        expect.objectContaining({
          type: 'POLICY',
          id: policyIds[0],
          policyId: policyIds[0],
        }),
      ]);
      expect(JSON.parse(scripted.chatRequests[0].user).facts).toEqual([
        expect.objectContaining({
          type: 'POLICY',
          text: expect.stringContaining(publishedText),
        }),
      ]);
    } finally {
      await prisma.policyArticle.deleteMany({
        where: { id: { in: policyIds } },
      });
    }
  });

  it('opens a published policy image from a citation and excludes it when unpublished', async () => {
    scripted.clear();
    const admin = await prisma.user.findUniqueOrThrow({
      where: { email: 'admin@rafconsult.test' },
    });
    const policy = await prisma.policyArticle.create({
      data: {
        title: 'Safety signs',
        category: 'SAFETY',
        body: 'See site signs.',
        status: 'PUBLISHED',
        createdBy: admin.id,
        createdByName: admin.fullName,
        updatedByName: admin.fullName,
      },
    });
    try {
      const image = await prisma.attachment.create({
        data: {
          policyId: policy.id,
          kind: 'POLICY_IMAGE',
          fileName: 'sign.png',
          mimeType: 'image/png',
          sizeBytes: 1,
          sha256: '1'.repeat(64),
          data: new Uint8Array([0]),
          uploadedBy: admin.id,
          uploadedByName: admin.fullName,
          readStatus: 'DONE',
        },
      });
      const text = 'Birchgrove access requires a hard hat.';
      await prisma.knowledgeChunk.create({
        data: {
          sourceType: 'POLICY_IMAGE',
          policyId: policy.id,
          attachmentId: image.id,
          label: 'Safety sign',
          text,
          position: 1,
        },
      });
      scripted.queueJson({
        answer: text,
        citations: ['F1'],
        outOfScope: false,
      });
      const current = await ask(workerCookie, 'Birchgrove access');
      const link = {
        type: 'POLICY_IMAGE',
        id: image.id,
        policyId: policy.id,
        attachmentId: image.id,
      };
      expect(current.answer.citations).toEqual([expect.objectContaining(link)]);
      await request(app.getHttpServer())
        .get(`/attachments/${current.answer.citations[0].attachmentId}`)
        .set('Cookie', workerCookie)
        .expect(200);
      await prisma.chatMessage.update({
        where: { id: current.answer.id },
        data: { citations: [{ ...link, policyId: null }] },
      });
      const history = await request(app.getHttpServer())
        .get(`/assistant/conversations/${current.conversation.id}`)
        .set('Cookie', workerCookie)
        .expect(200);
      expect(history.body.data.messages[1].citations[0]).toMatchObject(link);
      await prisma.policyArticle.update({
        where: { id: policy.id },
        data: { status: 'DRAFT' },
      });
      expect((await ask(workerCookie, 'Birchgrove access')).answer.status).toBe(
        'OUT_OF_SCOPE',
      );
      await request(app.getHttpServer())
        .get(`/attachments/${image.id}`)
        .set('Cookie', workerCookie)
        .expect(404);
      expect(scripted.chatRequests).toHaveLength(1);
    } finally {
      await prisma.policyArticle.delete({ where: { id: policy.id } });
    }
  });

  it('finds receipt passages only for the owning PM', async () => {
    scripted.clear();
    const owner = await prisma.user.findUniqueOrThrow({
      where: { email: 'pm@rafconsult.test' },
    });
    const receiptText = 'Oakfield calibration certificate.';
    const fixture = await prisma.$transaction(async (tx) => {
      const project = await tx.project.create({
        data: {
          ownerId: owner.id,
          name: 'Retrieval fixture',
          description: 'Assistant source test',
          budget: 1000,
          startDate: new Date('2026-01-01'),
          endDate: new Date('2027-01-01'),
        },
      });
      const attachment = await tx.attachment.create({
        data: {
          kind: 'RECEIPT',
          fileName: 'retrieval-receipt.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 1,
          sha256: '0'.repeat(64),
          data: new Uint8Array([0]),
          uploadedBy: owner.id,
          uploadedByName: owner.fullName,
          readStatus: 'DONE',
        },
      });
      const expense = await tx.expense.create({
        data: {
          projectId: project.id,
          receiptId: attachment.id,
          description: 'Assistant source test',
          category: 'OTHER',
          amount: 10,
          expenseDate: new Date('2026-01-02'),
          submittedBy: owner.id,
          submittedByName: owner.fullName,
        },
      });
      await tx.knowledgeChunk.create({
        data: {
          sourceType: 'RECEIPT',
          attachmentId: attachment.id,
          projectId: project.id,
          label: 'Retrieval receipt',
          text: receiptText,
          position: 1,
        },
      });
      return { project, attachment, expense };
    });
    try {
      const other = await ask(workerCookie, 'Oakfield calibration');
      expect(other.answer.status).toBe('OUT_OF_SCOPE');
      expect(scripted.chatRequests).toHaveLength(0);

      scripted.queueJson({
        answer: receiptText,
        citations: ['F1'],
        outOfScope: false,
      });
      const current = await ask(pmCookie, 'Oakfield calibration');
      expect(current.answer.status).toBe('ANSWERED');
      expect(current.answer.citations).toEqual([
        expect.objectContaining({
          type: 'RECEIPT',
          id: fixture.attachment.id,
          attachmentId: fixture.attachment.id,
          projectId: fixture.project.id,
        }),
      ]);
      await request(app.getHttpServer())
        .get(`/attachments/${current.answer.citations[0].attachmentId}`)
        .set('Cookie', pmCookie)
        .expect(200);
      await request(app.getHttpServer())
        .get(`/attachments/${fixture.attachment.id}`)
        .set('Cookie', workerCookie)
        .expect(404);
      await prisma.chatMessage.update({
        where: { id: current.answer.id },
        data: {
          citations: [
            { type: 'RECEIPT', id: fixture.attachment.id, attachmentId: null },
          ],
        },
      });
      const history = await request(app.getHttpServer())
        .get(`/assistant/conversations/${current.conversation.id}`)
        .set('Cookie', pmCookie)
        .expect(200);
      expect(history.body.data.messages[1].citations[0].attachmentId).toBe(
        fixture.attachment.id,
      );
      await prisma.expense.update({
        where: { id: fixture.expense.id },
        data: { deletedAt: new Date() },
      });
      const removed = await ask(pmCookie, 'Oakfield calibration');
      expect(removed.answer.status).toBe('OUT_OF_SCOPE');
    } finally {
      await prisma.expense.delete({ where: { id: fixture.expense.id } });
      await prisma.attachment.delete({ where: { id: fixture.attachment.id } });
      await prisma.project.delete({ where: { id: fixture.project.id } });
    }
  });

  it('uses task, milestone and delay details and keeps the latest 20 expenses manager-only', async () => {
    const pm = await prisma.user.findUniqueOrThrow({
      where: { email: 'pm@rafconsult.test' },
    });
    const worker = await prisma.user.findUniqueOrThrow({
      where: { email: 'worker@rafconsult.test' },
    });
    const project = await prisma.project.create({
      data: {
        name: 'OrchidWorks',
        description: 'Test',
        ownerId: pm.id,
        budget: 2500,
        startDate: new Date('2024-01-01'),
        endDate: new Date('2027-01-01'),
        members: { create: { userId: worker.id, role: 'MEMBER' } },
      },
    });
    const projectId = project.id;
    const factsFor = async (cookie: string, question: string) => {
      scripted.clear();
      scripted.queueJson({
        answer: 'Ready.',
        citations: ['F1'],
        outOfScope: false,
      });
      await ask(cookie, question);
      return JSON.parse(scripted.chatRequests[0].user).facts as {
        type: string;
        text: string;
      }[];
    };
    try {
      const milestone = await prisma.milestone.create({
        data: {
          projectId,
          name: 'Site survey',
          targetDate: new Date('2024-05-01'),
        },
      });
      const task = await prisma.task.create({
        data: {
          projectId,
          milestoneId: milestone.id,
          title: 'Check levels',
          dueDate: new Date('2024-04-01'),
          priority: 'HIGH',
          createdBy: pm.id,
          assigneeId: worker.id,
        },
      });
      await prisma.projectDelayLog.create({
        data: {
          projectId,
          targetId: task.id,
          targetType: 'TASK',
          targetDateAtLog: task.dueDate,
          loggedBy: pm.id,
          loggedByName: pm.fullName,
          category: 'RESOURCE_SHORTAGE',
        },
      });
      await prisma.expense.createMany({
        data: Array.from({ length: 21 }, (_, index) => ({
          projectId,
          description: 'Delivery item ' + index,
          amount: 10,
          category: 'OTHER' as const,
          expenseDate: new Date('2024-03-01'),
          createdAt: new Date(Date.UTC(2024, 2, index + 1)),
          submittedBy: pm.id,
          submittedByName: pm.fullName,
        })),
      });
      const query = 'What is happening on OrchidWorks?';
      const manager = await factsFor(pmCookie, query);
      expect(manager.filter((f) => f.type === 'EXPENSE')).toHaveLength(20);
      expect(JSON.stringify(manager)).not.toContain('Delivery item 0');
      expect(manager.find((f) => f.type === 'PROJECT')?.text).toContain(
        'Health',
      );
      expect(manager.find((f) => f.type === 'BUDGET')?.text).toContain(
        '2,500.00',
      );
      const overview = await factsFor(pmCookie, 'What are my project budgets?');
      expect(
        overview.some(
          (f) => f.type === 'BUDGET' && f.text.includes('OrchidWorks'),
        ),
      ).toBe(true);
      const member = await factsFor(workerCookie, query);
      expect(
        member.some((f) => ['BUDGET', 'EXPENSE', 'RECEIPT'].includes(f.type)),
      ).toBe(false);
      expect(member.find((f) => f.type === 'TASK')?.text).toContain(
        worker.fullName,
      );
      expect(member.find((f) => f.type === 'MILESTONE')?.text).toContain(
        'overdue: yes',
      );
      expect(member.find((f) => f.type === 'DELAY_LOG')?.text).toContain(
        'Check levels',
      );
    } finally {
      await prisma.expense.deleteMany({ where: { projectId } });
      await prisma.project.delete({ where: { id: projectId } });
    }
  });
});
