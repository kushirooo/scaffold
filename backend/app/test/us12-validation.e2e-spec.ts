import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import {
  CSRF,
  createUs12App,
  expectError,
  loginAs,
  pngBytes,
  type Us12App,
} from './support/us12-app.js';

const ID = '8a7b6c5d-4e3f-4a1b-9c8d-7e6f5a4b3c2d';
const FORBIDDEN = 'You do not have permission to do this.';
const PREFIX = 'US12 validation ';

/** The key is blank in this suite: AI is off (contract 5.5). */
describe('US12 errors, roles and the key-blank path (e2e)', () => {
  let ctx: Us12App;
  let prisma: PrismaService;
  let admin: string;
  let pm: string;
  let worker: string;
  let viewer: string;
  const conversationIds: string[] = [];
  const policyIds: string[] = [];
  const projectIds: string[] = [];

  const http = () => request(ctx.app.getHttpServer());

  async function ask(cookie: string, question: string) {
    const response = await http()
      .post('/assistant/messages')
      .set('Cookie', cookie)
      .set(CSRF)
      .send({ question })
      .expect(201);
    conversationIds.push(response.body.data.conversation.id);
    return response.body.data;
  }

  async function createPolicy(body: Record<string, unknown> = {}) {
    const response = await http()
      .post('/policies')
      .set('Cookie', admin)
      .set(CSRF)
      .send({
        title: `${PREFIX}policy`,
        category: 'SAFETY',
        body: 'Wear a hard hat.',
        ...body,
      })
      .expect(201);
    policyIds.push(response.body.data.id);
    return response.body.data as { id: string };
  }

  beforeAll(async () => {
    ctx = await createUs12App();
    prisma = ctx.prisma;
    admin = await loginAs(ctx.app, 'admin@rafconsult.test');
    pm = await loginAs(ctx.app, 'pm@rafconsult.test');
    worker = await loginAs(ctx.app, 'worker@rafconsult.test');
    viewer = await loginAs(ctx.app, 'viewer@rafconsult.test');
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.chatConversation.deleteMany({
        where: { id: { in: conversationIds } },
      });
      await prisma.policyArticle.deleteMany({
        where: { id: { in: policyIds } },
      });
      await prisma.project.deleteMany({ where: { id: { in: projectIds } } });
    }
    await ctx?.app.close();
  });

  describe('questions (14.1)', () => {
    it.each([
      ['an empty question', { question: '' }],
      ['a blank question', { question: '   \n ' }],
      ['a missing question', {}],
      ['a question that is not text', { question: 12 }],
    ])(
      'rejects %s with VALIDATION_FAILED "Enter a question."',
      async (_n, body) => {
        const response = await http()
          .post('/assistant/messages')
          .set('Cookie', pm)
          .set(CSRF)
          .send(body);
        expectError(response, 400, 'VALIDATION_FAILED', 'Enter a question.');
      },
    );

    it('rejects more than 1,000 characters with QUESTION_TOO_LONG', async () => {
      const response = await http()
        .post('/assistant/messages')
        .set('Cookie', pm)
        .set(CSRF)
        .send({ question: 'a'.repeat(1001) });
      expectError(
        response,
        400,
        'QUESTION_TOO_LONG',
        'Questions must be 1,000 characters or fewer.',
      );
    });

    it('counts the trimmed question, so padding does not make it too long', async () => {
      const answer = await ask(
        pm,
        `${' '.repeat(50)}zzqxv nomatch${' '.repeat(2000)}`,
      );
      expect(answer.question.text).toBe('zzqxv nomatch');
    });

    it('rejects a conversation id that is not a UUID', async () => {
      const response = await http()
        .post('/assistant/messages')
        .set('Cookie', pm)
        .set(CSRF)
        .send({ question: 'zzqxv', conversationId: 'nope' });
      expectError(response, 400, 'INVALID_ID', 'The identifier is not valid.');
    });

    it('rejects a search shorter than 2 characters and an unknown field', async () => {
      const short = await http()
        .get('/assistant/conversations')
        .query({ search: 'a' })
        .set('Cookie', pm);
      expectError(
        short,
        400,
        'VALIDATION_FAILED',
        'Search must be 2 to 100 characters.',
      );
      const unknown = await http()
        .post('/assistant/messages')
        .set('Cookie', pm)
        .set(CSRF)
        .send({ question: 'zzqxv', extra: 1 });
      expect(unknown.status).toBe(400);
      expect(unknown.body.code).toBe('VALIDATION_FAILED');
    });
  });

  describe('escalation (14.4–14.6)', () => {
    it('gives ALREADY_ESCALATED and ESCALATION_CLOSED with the contract messages', async () => {
      const asked = await ask(worker, 'zzqxv nomatch escalation');
      expect(asked.answer.status).toBe('OUT_OF_SCOPE');
      const url = `/assistant/messages/${asked.answer.id}/escalate`;
      const first = await http()
        .post(url)
        .set('Cookie', worker)
        .set(CSRF)
        .send({ note: '  Please check.  ' })
        .expect(201);
      expect(first.body.message).toBe('Question sent to an admin.');
      expect(first.body.data.note).toBe('Please check.');
      expectError(
        await http().post(url).set('Cookie', worker).set(CSRF).send({}),
        409,
        'ALREADY_ESCALATED',
        'This answer has already been sent to an admin.',
      );

      const reply = `/assistant/escalations/${first.body.data.id}/reply`;
      const replied = await http()
        .post(reply)
        .set('Cookie', admin)
        .set(CSRF)
        .send({ reply: '  Yes, it is in force.  ' })
        .expect(200);
      expect(replied.body.data.reply).toBe('Yes, it is in force.');
      expectError(
        await http()
          .post(reply)
          .set('Cookie', admin)
          .set(CSRF)
          .send({ reply: 'Again' }),
        409,
        'ESCALATION_CLOSED',
        'This question already has a reply.',
      );
    });

    it('validates the note, the reply and the status filter', async () => {
      const asked = await ask(pm, 'zzqxv nomatch validation');
      expectError(
        await http()
          .post(`/assistant/messages/${asked.answer.id}/escalate`)
          .set('Cookie', pm)
          .set(CSRF)
          .send({ note: 'n'.repeat(501) }),
        400,
        'VALIDATION_FAILED',
        'The note must be 500 characters or fewer.',
      );
      for (const reply of ['', '   ', 'r'.repeat(2001)]) {
        expectError(
          await http()
            .post(`/assistant/escalations/${ID}/reply`)
            .set('Cookie', admin)
            .set(CSRF)
            .send({ reply }),
          400,
          'VALIDATION_FAILED',
          'Enter a reply of 1 to 2,000 characters.',
        );
      }
      expectError(
        await http()
          .get('/assistant/escalations')
          .query({ status: 'CLOSED' })
          .set('Cookie', admin),
        400,
        'INVALID_STATUS',
        'Select a valid status.',
      );
      expectError(
        await http()
          .post('/assistant/messages/not-a-uuid/escalate')
          .set('Cookie', pm)
          .set(CSRF)
          .send({}),
        400,
        'INVALID_ID',
        'The identifier is not valid.',
      );
      expect(
        (
          await http()
            .post(`/assistant/escalations/${ID}/reply`)
            .set('Cookie', admin)
            .set(CSRF)
            .send({ reply: 'Valid reply' })
        ).status,
      ).toBe(404);
    });
  });

  describe('policies (14.7–14.12)', () => {
    it('maps a bad category and a bad status to their codes', async () => {
      const cases: Array<
        [string, string, Record<string, unknown>, string, string]
      > = [
        [
          'post',
          '/policies',
          { title: 'T', category: 'NOPE', body: 'B' },
          'INVALID_POLICY_CATEGORY',
          'Select a valid policy category.',
        ],
        [
          'post',
          '/policies',
          { title: 'T', category: 'HR', body: 'B', status: 'ARCHIVED' },
          'INVALID_STATUS',
          'Select a valid status.',
        ],
        [
          'post',
          '/policies',
          { category: 'HR', body: 'B' },
          'VALIDATION_FAILED',
          'Enter a title of 1 to 200 characters.',
        ],
        [
          'post',
          '/policies',
          { title: '   ', category: 'HR', body: 'B' },
          'VALIDATION_FAILED',
          'Enter a title of 1 to 200 characters.',
        ],
        [
          'post',
          '/policies',
          { title: 'T'.repeat(201), category: 'HR', body: 'B' },
          'VALIDATION_FAILED',
          'Enter a title of 1 to 200 characters.',
        ],
        [
          'post',
          '/policies',
          { title: 'T', category: 'HR', body: '  \n ' },
          'VALIDATION_FAILED',
          'Enter a body of 1 to 20,000 characters.',
        ],
        [
          'post',
          '/policies',
          { title: 'T', category: 'HR', body: 'B'.repeat(20001) },
          'VALIDATION_FAILED',
          'Enter a body of 1 to 20,000 characters.',
        ],
        [
          'patch',
          `/policies/${ID}`,
          { category: 'NOPE' },
          'INVALID_POLICY_CATEGORY',
          'Select a valid policy category.',
        ],
        [
          'patch',
          `/policies/${ID}`,
          { status: 'NOPE' },
          'INVALID_STATUS',
          'Select a valid status.',
        ],
        [
          'patch',
          `/policies/${ID}`,
          { title: '  ' },
          'VALIDATION_FAILED',
          'Enter a title of 1 to 200 characters.',
        ],
        [
          'patch',
          `/policies/${ID}`,
          { title: null },
          'VALIDATION_FAILED',
          'Enter a title of 1 to 200 characters.',
        ],
        [
          'patch',
          `/policies/${ID}`,
          { body: '' },
          'VALIDATION_FAILED',
          'Enter a body of 1 to 20,000 characters.',
        ],
      ];
      for (const [method, url, body, code, message] of cases) {
        const response = await (
          method === 'post' ? http().post(url) : http().patch(url)
        )
          .set('Cookie', admin)
          .set(CSRF)
          .send(body);
        expectError(response, 400, code, message);
      }
      expectError(
        await http()
          .get('/policies')
          .query({ category: 'NOPE' })
          .set('Cookie', admin),
        400,
        'INVALID_POLICY_CATEGORY',
        'Select a valid policy category.',
      );
      expectError(
        await http()
          .get('/policies')
          .query({ status: 'NOPE' })
          .set('Cookie', admin),
        400,
        'INVALID_STATUS',
        'Select a valid status.',
      );
      expectError(
        await http()
          .get('/policies')
          .query({ search: 'a' })
          .set('Cookie', admin),
        400,
        'VALIDATION_FAILED',
        'Search must be 2 to 100 characters.',
      );
    });

    it('rejects a PATCH with no field to update, and an unknown policy', async () => {
      const policy = await createPolicy();
      expectError(
        await http()
          .patch(`/policies/${policy.id}`)
          .set('Cookie', admin)
          .set(CSRF)
          .send({}),
        400,
        'VALIDATION_FAILED',
        'Provide at least one field to update.',
      );
      expectError(
        await http()
          .patch(`/policies/${ID}`)
          .set('Cookie', admin)
          .set(CSRF)
          .send({ title: 'x' }),
        404,
        'NOT_FOUND',
        'The item was not found.',
      );
      expectError(
        await http().get('/policies/nope').set('Cookie', admin),
        400,
        'INVALID_ID',
        'The identifier is not valid.',
      );
    });

    it('trims title and body before it saves them', async () => {
      const policy = await createPolicy({
        title: `  ${PREFIX}trim  `,
        body: '  Padded body.  ',
      });
      const stored = await prisma.policyArticle.findUniqueOrThrow({
        where: { id: policy.id },
      });
      expect(stored.title).toBe(`${PREFIX}trim`);
      expect(stored.body).toBe('Padded body.');
    });

    it('rejects a caption over 200 characters and a missing file', async () => {
      const policy = await createPolicy();
      expectError(
        await http()
          .post(`/policies/${policy.id}/images`)
          .set('Cookie', admin)
          .set(CSRF)
          .field('caption', 'c'.repeat(201))
          .attach('file', pngBytes(1), 'sign.png'),
        400,
        'VALIDATION_FAILED',
        'The caption must be 200 characters or fewer.',
      );
      expectError(
        await http()
          .post(`/policies/${policy.id}/images`)
          .set('Cookie', admin)
          .set(CSRF)
          .field('caption', 'ok'),
        400,
        'FILE_REQUIRED',
        'Choose a file to upload.',
      );
      expectError(
        await http()
          .post(`/policies/${policy.id}/images`)
          .set('Cookie', admin)
          .set(CSRF)
          .attach('file', Buffer.from('%PDF-1.4 not an image'), 'a.pdf'),
        400,
        'INVALID_FILE_TYPE',
        'Upload a JPEG, PNG or WebP image.',
      );
    });

    it('allows 10 images and refuses the 11th with TOO_MANY_IMAGES', async () => {
      const policy = await createPolicy();
      const adminUser = await prisma.user.findUniqueOrThrow({
        where: { email: 'admin@rafconsult.test' },
      });
      await prisma.attachment.createMany({
        data: Array.from({ length: 9 }, (_, index) => ({
          kind: 'POLICY_IMAGE' as const,
          policyId: policy.id,
          fileName: `fill-${index}.png`,
          mimeType: 'image/png',
          sizeBytes: 1,
          sha256: String(index).repeat(64).slice(0, 64),
          data: new Uint8Array([0]),
          uploadedBy: adminUser.id,
          uploadedByName: adminUser.fullName,
          readStatus: 'DONE' as const,
        })),
      });
      const tenth = await http()
        .post(`/policies/${policy.id}/images`)
        .set('Cookie', admin)
        .set(CSRF)
        .field('caption', '  Tenth  ')
        .attach('file', pngBytes(10), 'tenth.png')
        .expect(201);
      expect(tenth.body.message).toBe('Image added.');
      expect(tenth.body.data).toMatchObject({
        fileName: 'tenth.png',
        mimeType: 'image/png',
        caption: 'Tenth',
        readStatus: 'PENDING',
      });
      expectError(
        await http()
          .post(`/policies/${policy.id}/images`)
          .set('Cookie', admin)
          .set(CSRF)
          .attach('file', pngBytes(11), 'eleventh.png'),
        409,
        'TOO_MANY_IMAGES',
        'A policy can have at most 10 images.',
      );
    });
  });

  describe('the image cap under load', () => {
    it('lets only one of two simultaneous uploads take the last place', async () => {
      const policy = await createPolicy();
      const adminUser = await prisma.user.findUniqueOrThrow({
        where: { email: 'admin@rafconsult.test' },
      });
      await prisma.attachment.createMany({
        data: Array.from({ length: 9 }, (_, index) => ({
          kind: 'POLICY_IMAGE' as const,
          policyId: policy.id,
          fileName: `race-${index}.png`,
          mimeType: 'image/png',
          sizeBytes: 1,
          sha256: String(index).repeat(64).slice(0, 64),
          data: new Uint8Array([0]),
          uploadedBy: adminUser.id,
          uploadedByName: adminUser.fullName,
          readStatus: 'DONE' as const,
        })),
      });
      const upload = (seed: number) =>
        http()
          .post(`/policies/${policy.id}/images`)
          .set('Cookie', admin)
          .set(CSRF)
          .attach('file', pngBytes(seed), `race-${seed}.png`);
      const results = await Promise.all([upload(21), upload(22)]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(results.find((r) => r.status === 409)?.body.code).toBe(
        'TOO_MANY_IMAGES',
      );
      expect(
        await prisma.attachment.count({ where: { policyId: policy.id } }),
      ).toBe(10);
    });
  });

  describe('roles (6, 1.2)', () => {
    const routes: Array<[string, string, Record<string, unknown> | undefined]> =
      [
        ['post', '/assistant/messages', { question: 'hello' }],
        ['get', '/assistant/conversations', undefined],
        ['get', `/assistant/conversations/${ID}`, undefined],
        ['post', `/assistant/messages/${ID}/escalate`, {}],
        ['get', '/assistant/escalations', undefined],
        ['post', `/assistant/escalations/${ID}/reply`, { reply: 'ok' }],
        ['get', '/policies', undefined],
        ['get', `/policies/${ID}`, undefined],
        ['post', '/policies', { title: 'T', category: 'HR', body: 'B' }],
        ['patch', `/policies/${ID}`, { title: 'T' }],
        ['post', `/policies/${ID}/images`, undefined],
        ['delete', `/policies/${ID}/images/${ID}`, undefined],
      ];

    async function call(
      cookie: string,
      method: string,
      url: string,
      body?: Record<string, unknown>,
    ) {
      const agent = http();
      const req =
        method === 'get'
          ? agent.get(url)
          : method === 'post'
            ? agent.post(url)
            : method === 'patch'
              ? agent.patch(url)
              : agent.delete(url);
      req.set('Cookie', cookie).set(CSRF);
      if (body) req.send(body);
      return req;
    }

    it.each(routes)(
      'gives a Viewer 403 on %s %s',
      async (method, url, body) => {
        expectError(
          await call(viewer, method, url, body),
          403,
          'FORBIDDEN_ROLE',
          FORBIDDEN,
        );
      },
    );

    it('checks the role before the body, so a Viewer with a bad body gets 403', async () => {
      expectError(
        await call(viewer, 'post', '/assistant/messages', {}),
        403,
        'FORBIDDEN_ROLE',
        FORBIDDEN,
      );
      expectError(
        await call(pm, 'post', '/policies', { title: '' }),
        403,
        'FORBIDDEN_ROLE',
        FORBIDDEN,
      );
    });

    it('does not let the Admin ask, list or open conversations, or escalate', async () => {
      for (const [method, url, body] of routes.slice(0, 4)) {
        expectError(
          await call(admin, method, url, body),
          403,
          'FORBIDDEN_ROLE',
          FORBIDDEN,
        );
      }
    });

    it('keeps the inbox, the reply and policy writes to the Admin', async () => {
      for (const cookie of [pm, worker]) {
        for (const [method, url, body] of routes
          .slice(4, 6)
          .concat(routes.slice(8))) {
          expectError(
            await call(cookie, method, url, body),
            403,
            'FORBIDDEN_ROLE',
            FORBIDDEN,
          );
        }
      }
    });

    it('lets the Admin, a PM and a Worker read the policy library', async () => {
      const policy = await createPolicy({
        status: 'PUBLISHED',
        title: `${PREFIX}read`,
      });
      const draft = await createPolicy({ title: `${PREFIX}draft` });
      for (const cookie of [admin, pm, worker]) {
        await http().get('/policies').set('Cookie', cookie).expect(200);
        await http()
          .get(`/policies/${policy.id}`)
          .set('Cookie', cookie)
          .expect(200);
      }
      await http()
        .get(`/policies/${draft.id}`)
        .set('Cookie', admin)
        .expect(200);
      expectError(
        await http().get(`/policies/${draft.id}`).set('Cookie', pm),
        404,
        'NOT_FOUND',
        'The item was not found.',
      );
    });
  });

  describe('the key is blank (5.5)', () => {
    it('saves the question, answers AI_DISABLED, and lets the user escalate', async () => {
      const owner = await prisma.user.findUniqueOrThrow({
        where: { email: 'pm@rafconsult.test' },
      });
      const project = await prisma.project.create({
        data: {
          ownerId: owner.id,
          name: 'Zephyrwick Annex',
          description: 'US12 blank key',
          budget: 1000,
          startDate: new Date('2026-01-01'),
          endDate: new Date('2027-01-01'),
        },
      });
      projectIds.push(project.id);
      const asked = await ask(pm, 'What is the status of Zephyrwick Annex?');
      expect(asked.answer).toMatchObject({
        status: 'AI_DISABLED',
        text: "The assistant isn't set up yet. You can send your question to an admin.",
        source: 'RULES',
        model: null,
        citations: [],
      });
      const detail = await http()
        .get(`/assistant/conversations/${asked.conversation.id}`)
        .set('Cookie', pm)
        .expect(200);
      expect(
        detail.body.data.messages.map((m: { role: string }) => m.role),
      ).toEqual(['USER', 'ASSISTANT']);
      const escalated = await http()
        .post(`/assistant/messages/${asked.answer.id}/escalate`)
        .set('Cookie', pm)
        .set(CSRF)
        .send({})
        .expect(201);
      expect(escalated.body.data).toMatchObject({
        status: 'OPEN',
        answerStatus: 'AI_DISABLED',
        question: 'What is the status of Zephyrwick Annex?',
      });
    });
  });
});
