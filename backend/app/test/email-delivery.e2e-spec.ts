import { Test, type TestingModule } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { ACCESS_TOKEN_COOKIE } from '../src/auth/auth.types.js';
import { CSRF_HEADER } from '../src/auth/guards/csrf.guard.js';
import { addDays, todayInTimeZone } from '../src/common/date.js';
import { EMAIL_SENDER, EmailSendError } from '../src/email/email-sender.js';
import type { MemoryEmailSender } from '../src/email/senders/memory-email.sender.js';
import { EmailBridgeService } from '../src/email-notifications/email-bridge.service.js';
import { EmailLinksService } from '../src/email-notifications/email-links.service.js';
import { EmailOutboxSender } from '../src/email-notifications/email-outbox-sender.service.js';
import { NotificationEmailsJob } from '../src/email-notifications/notification-emails.job.js';
import { signUnsubscribeToken } from '../src/email-notifications/unsubscribe-token.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

const PASSWORD = process.env.SEED_PASSWORD;
const CSRF = { [CSRF_HEADER]: '1' };
const PREFIX = 'US21 delivery ';
const USER_PREFIX = 'us21-delivery-';
const TIME_ZONE = process.env.APP_TIMEZONE ?? 'Asia/Kuala_Lumpur';
const TODAY = todayInTimeZone(TIME_ZONE);

if (!PASSWORD) {
  throw new Error('SEED_PASSWORD is not set for the e2e suite.');
}

function accessCookie(response: request.Response): string {
  const raw = response.headers['set-cookie'];
  const cookies = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const token = cookies.find((cookie) =>
    cookie.startsWith(`${ACCESS_TOKEN_COOKIE}=`),
  );
  if (!token) {
    throw new Error(`Login did not set the ${ACCESS_TOKEN_COOKIE} cookie`);
  }
  return token.split(';', 1)[0];
}

interface Account {
  cookie: string;
  id: string;
  email: string;
  name: string;
}

const WORKER_TOPICS = [
  'TASK_ASSIGNED',
  'MILESTONE_UPDATE',
  'DEADLINE_APPROACHING',
  'PROJECT_ASSIGNED',
  'ANNOUNCEMENT',
];

describe('US21 email delivery (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let memory: MemoryEmailSender;
  let links: EmailLinksService;
  let job: NotificationEmailsJob;
  let bridge: EmailBridgeService;
  let sender: EmailOutboxSender;
  let secret: string;
  let admin: Account;
  let pm: Account;
  let worker: Account;
  let viewer: Account;

  async function login(email: string): Promise<Account> {
    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .set(CSRF)
      .send({ email, password: PASSWORD })
      .expect(200);
    return {
      cookie: accessCookie(response),
      id: response.body.user.id as string,
      email,
      name: response.body.user.fullName as string,
    };
  }

  const as = (account: Account) => ({ Cookie: account.cookie, ...CSRF });

  async function createProject(name: string): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/projects')
      .set(as(pm))
      .send({
        name: `${PREFIX}${name}`,
        description: 'US21 delivery coverage.',
        startDate: addDays(TODAY, -30),
        endDate: addDays(TODAY, 90),
        budget: 1000,
      })
      .expect(201);
    return response.body.id as string;
  }

  async function addWorker(projectId: string, userId = worker.id) {
    await prisma.projectMember.create({
      data: { projectId, userId, role: 'MEMBER' },
    });
  }

  async function assignTask(
    projectId: string,
    assigneeId = worker.id,
    title = 'Pour slab',
  ): Promise<string> {
    const response = await request(app.getHttpServer())
      .post(`/projects/${projectId}/tasks`)
      .set(as(pm))
      .send({
        title,
        dueDate: addDays(TODAY, 5),
        priority: 'MEDIUM',
        assigneeId,
      })
      .expect(201);
    return (response.body.data as { id: string }).id;
  }

  function tokenFor(
    userId: string,
    topic: Parameters<typeof signUnsubscribeToken>[2],
  ) {
    return signUnsubscribeToken(secret, userId, topic);
  }

  async function wipe(): Promise<void> {
    const accounts = [admin, pm, worker, viewer].filter(Boolean);
    await prisma.emailPreference.deleteMany({
      where: { userId: { in: accounts.map((account) => account.id) } },
    });
    await prisma.emailOutbox.deleteMany({
      where: {
        OR: [
          { subject: { contains: 'US21' } },
          { toEmail: { startsWith: USER_PREFIX } },
          { announcementId: { not: null } },
        ],
      },
    });
    await prisma.announcement.deleteMany();
    await prisma.project.deleteMany({
      where: { name: { startsWith: PREFIX } },
    });
    await prisma.user.deleteMany({
      where: { email: { startsWith: USER_PREFIX } },
    });
  }

  async function createUser(label: string, isActive = true) {
    return prisma.user.create({
      data: {
        email: `${USER_PREFIX}${label}-${Date.now()}@rafconsult.test`,
        fullName: `US21 ${label}`,
        role: 'WORKER',
        isActive,
      },
    });
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    configureApp(app, moduleFixture.get(ConfigService));
    await app.init();

    prisma = moduleFixture.get(PrismaService);
    memory = app.get<MemoryEmailSender>(EMAIL_SENDER);
    links = app.get(EmailLinksService);
    job = app.get(NotificationEmailsJob);
    bridge = app.get(EmailBridgeService);
    sender = app.get(EmailOutboxSender);
    secret = app.get(ConfigService).getOrThrow<string>('JWT_SECRET');

    admin = await login('admin@rafconsult.test');
    pm = await login('pm@rafconsult.test');
    worker = await login('worker@rafconsult.test');
    viewer = await login('viewer@rafconsult.test');
  });

  beforeEach(async () => {
    await wipe();
    memory.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    if (prisma) {
      await wipe();
    }
    if (app) {
      await app.close();
    }
  });

  describe('GET /me/email-preferences', () => {
    it('shows a worker the worker topics, in order, with the defaults', async () => {
      const response = await request(app.getHttpServer())
        .get('/me/email-preferences')
        .set('Cookie', worker.cookie)
        .expect(200);

      expect(response.body.data.email).toBe(worker.email);
      expect(response.body.data.topics).toEqual([
        {
          topic: 'TASK_ASSIGNED',
          label: 'New task assigned',
          description: 'When a project manager gives you a task.',
          enabled: true,
          defaultEnabled: true,
        },
        {
          topic: 'MILESTONE_UPDATE',
          label: 'Milestone updates',
          description:
            'When a milestone in your project is complete, overdue or moved.',
          enabled: true,
          defaultEnabled: true,
        },
        {
          topic: 'DEADLINE_APPROACHING',
          label: 'Deadline approaching',
          description: 'On the morning a task or milestone you own is due.',
          enabled: true,
          defaultEnabled: true,
        },
        {
          topic: 'PROJECT_ASSIGNED',
          label: 'Added to a project',
          description: 'When a project manager adds you to a project.',
          enabled: false,
          defaultEnabled: false,
        },
        {
          topic: 'ANNOUNCEMENT',
          label: 'Announcements',
          description: 'Messages from the admin to everyone.',
          enabled: true,
          defaultEnabled: true,
        },
      ]);
    });

    it('shows the project manager, the admin and the viewer only their topics', async () => {
      const topicsOf = async (account: Account) => {
        const response = await request(app.getHttpServer())
          .get('/me/email-preferences')
          .set('Cookie', account.cookie)
          .expect(200);
        return (response.body.data.topics as Array<{ topic: string }>).map(
          (item) => item.topic,
        );
      };
      expect(await topicsOf(pm)).toEqual([
        'MILESTONE_UPDATE',
        'DEADLINE_APPROACHING',
        'BUDGET_ALERT',
        'EXPENSE_DECISION',
        'AI_UPDATES',
        'ANNOUNCEMENT',
      ]);
      expect(await topicsOf(admin)).toEqual(['ANNOUNCEMENT']);
      expect(await topicsOf(viewer)).toEqual(['ANNOUNCEMENT']);
    });

    it('needs a signed-in user', async () => {
      const response = await request(app.getHttpServer())
        .get('/me/email-preferences')
        .expect(401);
      expect(response.body.code).toBe('UNAUTHENTICATED');
    });
  });

  describe('PATCH /me/email-preferences', () => {
    const patch = (account: Account, body: unknown) =>
      request(app.getHttpServer())
        .patch('/me/email-preferences')
        .set(as(account))
        .send(body as object);

    it('saves the fields sent and answers with the new settings', async () => {
      const response = await patch(worker, {
        deadlineApproaching: false,
        projectAssigned: true,
      }).expect(200);

      expect(response.body.message).toBe('Email settings saved.');
      const topics = response.body.data.topics as Array<{
        topic: string;
        enabled: boolean;
      }>;
      expect(topics.map((item) => item.topic)).toEqual(WORKER_TOPICS);
      expect(
        Object.fromEntries(topics.map((item) => [item.topic, item.enabled])),
      ).toMatchObject({
        TASK_ASSIGNED: true,
        DEADLINE_APPROACHING: false,
        PROJECT_ASSIGNED: true,
      });

      // Saved, and saving twice is harmless.
      await patch(worker, { deadlineApproaching: false }).expect(200);
      expect(
        await prisma.emailPreference.findMany({
          where: { userId: worker.id },
          orderBy: { topic: 'asc' },
          select: { topic: true, enabled: true },
        }),
      ).toEqual([
        { topic: 'DEADLINE_APPROACHING', enabled: false },
        { topic: 'PROJECT_ASSIGNED', enabled: true },
      ]);
    });

    it('lets every role change the announcement switch', async () => {
      for (const account of [admin, pm, worker, viewer]) {
        const response = await patch(account, { announcement: false }).expect(
          200,
        );
        const item = (
          response.body.data.topics as Array<{
            topic: string;
            enabled: boolean;
          }>
        ).find((topic) => topic.topic === 'ANNOUNCEMENT');
        expect(item?.enabled).toBe(false);
      }
    });

    it('refuses a topic that is not shown to the role, and writes nothing', async () => {
      const response = await patch(viewer, {
        announcement: false,
        taskAssigned: true,
      }).expect(400);

      expect(response.body).toMatchObject({
        statusCode: 400,
        code: 'TOPIC_NOT_AVAILABLE',
        message: 'This email type is not available for your role.',
      });
      expect(
        await prisma.emailPreference.count({ where: { userId: viewer.id } }),
      ).toBe(0);
      await patch(worker, { budgetAlert: true }).expect(400);
      await patch(pm, { projectAssigned: true }).expect(400);
      await patch(admin, { budgetAlert: false }).expect(400);
    });

    it('refuses an empty body, a value that is not a boolean and an unknown field', async () => {
      const empty = await patch(worker, {}).expect(400);
      expect(empty.body).toMatchObject({
        code: 'VALIDATION_FAILED',
        message: 'Change at least one email setting.',
      });
      for (const body of [
        { taskAssigned: 'true' },
        { taskAssigned: 1 },
        { taskAssigned: null },
        { nope: true },
      ]) {
        const response = await patch(worker, body).expect(400);
        expect(response.body.code).toBe('VALIDATION_FAILED');
      }
      expect(
        await prisma.emailPreference.count({ where: { userId: worker.id } }),
      ).toBe(0);
    });

    it('needs the CSRF header and a session', async () => {
      const noCsrf = await request(app.getHttpServer())
        .patch('/me/email-preferences')
        .set('Cookie', worker.cookie)
        .send({ taskAssigned: false })
        .expect(403);
      expect(noCsrf.body.code).toBe('CSRF_MISSING');
      await request(app.getHttpServer())
        .patch('/me/email-preferences')
        .set(CSRF)
        .send({ taskAssigned: false })
        .expect(401);
    });
  });

  describe('unsubscribe (public)', () => {
    const check = (token: unknown) =>
      request(app.getHttpServer())
        .get('/email-preferences/unsubscribe')
        .query({ token: token as string });
    const submit = (body: unknown) =>
      request(app.getHttpServer())
        .post('/email-preferences/unsubscribe')
        .set(CSRF)
        .send(body as object);

    it('shows the topic and a masked address, and changes nothing', async () => {
      const token = tokenFor(worker.id, 'DEADLINE_APPROACHING');

      const response = await check(token).expect(200);

      expect(response.body).toEqual({
        data: {
          topic: 'DEADLINE_APPROACHING',
          label: 'Deadline approaching',
          enabled: true,
          email: 'w***@rafconsult.test',
        },
      });
      expect(response.headers['cache-control']).toBe('no-store');
      expect(
        await prisma.emailPreference.count({ where: { userId: worker.id } }),
      ).toBe(0);
      // The cookie is ignored: the same body with a bogus one.
      const withCookie = await check(token)
        .set('Cookie', 'mars_at=garbage')
        .expect(200);
      expect(withCookie.body).toEqual(response.body);
    });

    it('turns one topic off on a click, and twice changes nothing more', async () => {
      const token = tokenFor(worker.id, 'DEADLINE_APPROACHING');

      const first = await submit({ token }).expect(200);
      expect(first.body).toEqual({
        message: 'You will no longer get Deadline approaching emails.',
        data: {
          topic: 'DEADLINE_APPROACHING',
          label: 'Deadline approaching',
          all: false,
        },
      });
      await submit({ token, all: false }).expect(200);

      expect(
        await prisma.emailPreference.findMany({ where: { userId: worker.id } }),
      ).toEqual([
        expect.objectContaining({
          topic: 'DEADLINE_APPROACHING',
          enabled: false,
        }),
      ]);
      const after = await check(token).expect(200);
      expect(after.body.data.enabled).toBe(false);
    });

    it('turns every topic off with `all`', async () => {
      const response = await submit({
        token: tokenFor(worker.id, 'TASK_ASSIGNED'),
        all: true,
      }).expect(200);

      expect(response.body).toEqual({
        message: 'You will no longer get emails from MARS.',
        data: { topic: 'TASK_ASSIGNED', label: 'New task assigned', all: true },
      });
      const saved = await prisma.emailPreference.findMany({
        where: { userId: worker.id },
      });
      expect(saved).toHaveLength(8);
      expect(saved.every((row) => !row.enabled)).toBe(true);
    });

    it('needs `all` to be a real boolean, and the CSRF header', async () => {
      const token = tokenFor(worker.id, 'TASK_ASSIGNED');
      for (const all of ['true', 1, 'false', null]) {
        const response = await submit({ token, all }).expect(400);
        expect(response.body.code).toBe('VALIDATION_FAILED');
      }
      expect(
        await prisma.emailPreference.count({ where: { userId: worker.id } }),
      ).toBe(0);

      const noCsrf = await request(app.getHttpServer())
        .post('/email-preferences/unsubscribe')
        .send({ token })
        .expect(403);
      expect(noCsrf.body.code).toBe('CSRF_MISSING');
    });

    it('answers 400 INVALID_UNSUBSCRIBE_LINK for a tampered, malformed or unknown link', async () => {
      const good = tokenFor(worker.id, 'TASK_ASSIGNED');
      const [payload, signature] = good.split('.');
      const other = tokenFor(worker.id, 'BUDGET_ALERT').split('.')[0];
      const tokens: unknown[] = [
        `${other}.${signature}`,
        `${payload}.${signature.slice(0, -3)}abc`,
        `${payload}.`,
        'garbage',
        `${good}.extra`,
        'a'.repeat(2000),
        '%%%.%%%',
        tokenFor('00000000-0000-4000-8000-000000000000', 'TASK_ASSIGNED'),
      ];
      for (const token of tokens) {
        for (const response of [
          await check(token).expect(400),
          await submit({ token }).expect(400),
        ]) {
          expect(response.body).toMatchObject({
            statusCode: 400,
            code: 'INVALID_UNSUBSCRIBE_LINK',
            message: 'This unsubscribe link is not valid.',
          });
        }
      }
      // Missing, repeated and non-string tokens.
      await request(app.getHttpServer())
        .get('/email-preferences/unsubscribe')
        .expect(400)
        .expect((response) => {
          expect(response.body.code).toBe('INVALID_UNSUBSCRIBE_LINK');
        });
      await request(app.getHttpServer())
        .get(`/email-preferences/unsubscribe?token=${good}&token=${good}`)
        .expect(400);
      for (const body of [
        {},
        { token: 5 },
        { token: ['a.b'] },
        { token: null },
      ]) {
        const response = await submit(body).expect(400);
        expect(response.body.code).toBe('INVALID_UNSUBSCRIBE_LINK');
      }
      expect(await prisma.emailPreference.count()).toBe(0);
    });

    it('answers 400 for a user who was deleted', async () => {
      const gone = await createUser('gone');
      const token = tokenFor(gone.id, 'TASK_ASSIGNED');
      await prisma.user.delete({ where: { id: gone.id } });

      for (const response of [
        await check(token).expect(400),
        await submit({ token }).expect(400),
      ]) {
        expect(response.body.code).toBe('INVALID_UNSUBSCRIBE_LINK');
      }
    });

    it('follows the link of a real email', async () => {
      const projectId = await createProject('link');
      await addWorker(projectId);
      await assignTask(projectId);
      await bridge.run(undefined, { projectIds: [projectId] });
      const row = await prisma.emailOutbox.findFirstOrThrow({
        where: { userId: worker.id },
      });
      const url = /Unsubscribe from these emails: (\S+)/.exec(
        row.textBody,
      )?.[1];
      expect(url).toBeDefined();
      const token = new URL(url as string).searchParams.get('token');
      expect(url).toMatch(/\/unsubscribe\?token=/);

      const response = await submit({ token }).expect(200);
      expect(response.body.data.topic).toBe('TASK_ASSIGNED');
    });
  });

  describe('announcements', () => {
    const create = (account: Account, body: unknown) =>
      request(app.getHttpServer())
        .post('/announcements')
        .set(as(account))
        .send(body as object);

    async function viewerRecipients(): Promise<number> {
      const viewers = await prisma.user.findMany({
        where: { role: 'VIEWER', isActive: true },
        select: { id: true },
      });
      const off = await prisma.emailPreference.count({
        where: {
          topic: 'ANNOUNCEMENT',
          enabled: false,
          userId: { in: viewers.map((v) => v.id) },
        },
      });
      return viewers.length - off;
    }

    it('lets only the admin send and read them', async () => {
      for (const account of [pm, worker, viewer]) {
        const sent = await create(account, {
          subject: 'US21 nope',
          body: 'Nope.',
        }).expect(403);
        expect(sent.body.code).toBe('FORBIDDEN_ROLE');
        await request(app.getHttpServer())
          .get('/announcements')
          .set('Cookie', account.cookie)
          .expect(403);
      }
      await request(app.getHttpServer())
        .post('/announcements')
        .set(CSRF)
        .send({ subject: 'US21 nope', body: 'Nope.' })
        .expect(401);
      expect(await prisma.announcement.count()).toBe(0);
    });

    it('gives a non-admin 403 before it looks at the body', async () => {
      for (const account of [pm, worker, viewer]) {
        for (const body of [
          {},
          { subject: '', body: '', roles: [] },
          { nope: 1 },
        ]) {
          const response = await create(account, body).expect(403);
          expect(response.body.code).toBe('FORBIDDEN_ROLE');
        }
      }
    });

    it('queues one email per recipient and answers with the delivery counts', async () => {
      const expected = await viewerRecipients();
      const response = await create(admin, {
        subject: 'US21 Office closed on 1 January',
        body: "The office is closed on 1 January for New Year's Day.\n\nSite work continues as planned.",
        roles: ['VIEWER'],
      }).expect(201);

      expect(response.body.message).toBe(
        expected === 1
          ? 'Announcement queued for 1 person.'
          : `Announcement queued for ${expected} people.`,
      );
      expect(response.body.data).toEqual({
        id: expect.any(String),
        subject: 'US21 Office closed on 1 January',
        body: "The office is closed on 1 January for New Year's Day.\n\nSite work continues as planned.",
        roles: ['VIEWER'],
        sentByName: admin.name,
        recipientCount: expected,
        createdAt: expect.any(String),
        delivery: { queued: expected, sent: 0, failed: 0 },
      });

      const rows = await prisma.emailOutbox.findMany({
        where: { announcementId: response.body.data.id as string },
      });
      expect(rows).toHaveLength(expected);
      expect(rows.every((row) => row.status === 'QUEUED')).toBe(true);
      const row = rows.find((candidate) => candidate.toEmail === viewer.email);
      expect(row).toMatchObject({
        topic: 'ANNOUNCEMENT',
        userId: viewer.id,
        subject: '[MARS] US21 Office closed on 1 January',
      });
      expect(row?.textBody).toContain('Sent by the RAF CONSULT admin team.');
      expect(row?.textBody).toContain(
        'You get this email because "Announcements" emails are turned on in MARS.',
      );
      expect(row?.htmlBody).toContain('raf-consult-logo.png');

      // The sender delivers them, and the history shows the live counts.
      const result = await sender.run(undefined, {
        outboxIds: rows.map((candidate) => candidate.id),
      });
      expect(result.sent).toBe(expected);
      expect(
        memory.messages.some(
          (message) =>
            message.to === viewer.email &&
            message.subject === '[MARS] US21 Office closed on 1 January',
        ),
      ).toBe(true);
      const history = await request(app.getHttpServer())
        .get('/announcements')
        .set('Cookie', admin.cookie)
        .expect(200);
      expect(history.body.data).toHaveLength(1);
      expect(history.body.data[0]).toMatchObject({
        id: response.body.data.id,
        delivery: { queued: 0, sent: expected, failed: 0 },
      });
    });

    it('leaves out a user who turned announcements off, and reports NO_RECIPIENTS', async () => {
      const viewers = await prisma.user.findMany({
        where: { role: 'VIEWER', isActive: true },
        select: { id: true },
      });
      await prisma.emailPreference.createMany({
        data: viewers.map((v) => ({
          userId: v.id,
          topic: 'ANNOUNCEMENT' as const,
          enabled: false,
        })),
        skipDuplicates: true,
      });

      const response = await create(admin, {
        subject: 'US21 Nobody',
        body: 'Nobody gets this.',
        roles: ['VIEWER'],
      }).expect(400);

      expect(response.body).toMatchObject({
        code: 'NO_RECIPIENTS',
        message: 'No active users with these roles get announcement emails.',
      });
      expect(await prisma.announcement.count()).toBe(0);
    });

    it('skips an inactive user', async () => {
      const inactive = await prisma.user.findFirst({
        where: { role: 'VIEWER', isActive: false },
      });
      const parked = inactive ?? (await createUser('inactive-viewer', false));
      const response = await create(admin, {
        subject: 'US21 Active only',
        body: 'Active only.',
        roles: ['VIEWER', 'WORKER'],
      }).expect(201);
      const rows = await prisma.emailOutbox.findMany({
        where: { announcementId: response.body.data.id as string },
      });
      expect(rows.some((row) => row.userId === parked.id)).toBe(false);
    });

    it.each([
      ['an empty list', []],
      ['a repeated role', ['WORKER', 'WORKER']],
      ['an unknown role', ['WORKER', 'CEO']],
      ['a string', 'WORKER'],
    ])('refuses %s with INVALID_ROLE', async (_name, roles) => {
      const response = await create(admin, {
        subject: 'US21 Roles',
        body: 'Body.',
        roles,
      }).expect(400);
      expect(response.body).toMatchObject({
        code: 'INVALID_ROLE',
        message: 'Select valid roles.',
      });
    });

    it('refuses a subject or body that breaks a length rule', async () => {
      const cases: Array<[Record<string, unknown>, string]> = [
        [
          { subject: '', body: 'Body.' },
          'Enter a subject of 1 to 150 characters.',
        ],
        [
          { subject: '   ', body: 'Body.' },
          'Enter a subject of 1 to 150 characters.',
        ],
        [
          { subject: 'x'.repeat(151), body: 'Body.' },
          'Enter a subject of 1 to 150 characters.',
        ],
        [
          { subject: 'US21 S', body: '' },
          'Enter a message of 1 to 5,000 characters.',
        ],
        [
          { subject: 'US21 S', body: 'x'.repeat(5001) },
          'Enter a message of 1 to 5,000 characters.',
        ],
        [{ body: 'Body.' }, 'Enter a subject of 1 to 150 characters.'],
      ];
      for (const [body, message] of cases) {
        const response = await create(admin, body).expect(400);
        expect(response.body).toMatchObject({
          code: 'VALIDATION_FAILED',
          message,
        });
      }
      await create(admin, {
        subject: 'x'.repeat(150),
        body: 'y'.repeat(5000),
        roles: ['VIEWER'],
      }).expect(201);
    });

    it('refuses the 6th announcement of the day with 429', async () => {
      for (let index = 0; index < 5; index += 1) {
        await create(admin, {
          subject: `US21 Daily ${index}`,
          body: 'Body.',
          roles: ['VIEWER'],
        }).expect(201);
      }

      const response = await create(admin, {
        subject: 'US21 Daily 6',
        body: 'Body.',
        roles: ['VIEWER'],
      }).expect(429);

      expect(response.body).toMatchObject({
        statusCode: 429,
        code: 'ANNOUNCEMENT_LIMIT',
        message: 'You can send up to 5 announcements a day.',
      });
      expect(await prisma.announcement.count()).toBe(5);
    });

    it('lets only 5 of many simultaneous announcements through', async () => {
      for (let index = 0; index < 3; index += 1) {
        await create(admin, {
          subject: `US21 Early ${index}`,
          body: 'Body.',
          roles: ['VIEWER'],
        }).expect(201);
      }

      const responses = await Promise.all(
        Array.from({ length: 8 }, (_, index) =>
          create(admin, {
            subject: `US21 Race ${index}`,
            body: 'Body.',
            roles: ['VIEWER'],
          }),
        ),
      );

      const statuses = responses.map((response) => response.status).sort();
      expect(statuses).toEqual([201, 201, 429, 429, 429, 429, 429, 429]);
      expect(await prisma.announcement.count()).toBe(5);
    });

    it('shows the newest 50, newest first', async () => {
      await prisma.announcement.createMany({
        data: Array.from({ length: 52 }, (_, index) => ({
          subject: `US21 History ${String(index).padStart(2, '0')}`,
          body: 'Body.',
          roles: ['VIEWER' as const],
          sentBy: admin.id,
          sentByName: admin.name,
          recipientCount: 0,
          createdAt: new Date(Date.now() - (60 - index) * 1000),
        })),
      });

      const response = await request(app.getHttpServer())
        .get('/announcements')
        .set('Cookie', admin.cookie)
        .expect(200);

      const list = response.body.data as Array<{
        subject: string;
        delivery: unknown;
      }>;
      expect(list).toHaveLength(50);
      expect(list[0].subject).toBe('US21 History 51');
      expect(list[49].subject).toBe('US21 History 02');
      expect(list[0].delivery).toEqual({ queued: 0, sent: 0, failed: 0 });
    });
  });

  describe('email deliveries', () => {
    async function row(
      status: 'QUEUED' | 'SENT' | 'FAILED',
      label: string,
      attempts = 0,
    ) {
      return prisma.emailOutbox.create({
        data: {
          userId: worker.id,
          toEmail: `${USER_PREFIX}${label}@rafconsult.test`,
          topic: 'TASK_ASSIGNED',
          subject: `[MARS] US21 ${label}`,
          textBody: 'SECRET TEXT BODY',
          htmlBody: '<p>SECRET HTML BODY</p>',
          status,
          attempts,
          lastError:
            status === 'FAILED'
              ? 'EmailSendError: Gmail API returned 503'
              : null,
          sentAt: status === 'SENT' ? new Date() : null,
        },
      });
    }

    it('lets only the admin read them', async () => {
      for (const account of [pm, worker, viewer]) {
        const response = await request(app.getHttpServer())
          .get('/email-deliveries')
          .set('Cookie', account.cookie)
          .expect(403);
        expect(response.body.code).toBe('FORBIDDEN_ROLE');
      }
      await request(app.getHttpServer()).get('/email-deliveries').expect(401);
    });

    it('gives a non-admin 403 before it looks at the query or the id', async () => {
      for (const account of [pm, worker, viewer]) {
        const list = await request(app.getHttpServer())
          .get('/email-deliveries')
          .query({ status: 'NOT_A_STATUS' })
          .set('Cookie', account.cookie)
          .expect(403);
        expect(list.body.code).toBe('FORBIDDEN_ROLE');
        const retry = await request(app.getHttpServer())
          .post('/email-deliveries/not-a-uuid/retry')
          .set(as(account))
          .expect(403);
        expect(retry.body.code).toBe('FORBIDDEN_ROLE');
      }
      await request(app.getHttpServer())
        .post('/email-deliveries/not-a-uuid/retry')
        .set(CSRF)
        .expect(401);
    });

    it('lists FAILED by default, never returns a body, and filters by status', async () => {
      const failed = await row('FAILED', 'failed', 5);
      const queued = await row('QUEUED', 'queued');
      const sent = await row('SENT', 'sent');

      const response = await request(app.getHttpServer())
        .get('/email-deliveries')
        .set('Cookie', admin.cookie)
        .expect(200);

      const mine = (response.body.data as Array<{ id: string }>).filter(
        (item) => [failed.id, queued.id, sent.id].includes(item.id),
      );
      expect(mine).toHaveLength(1);
      expect(mine[0]).toEqual({
        id: failed.id,
        toEmail: `${USER_PREFIX}failed@rafconsult.test`,
        topic: 'TASK_ASSIGNED',
        subject: '[MARS] US21 failed',
        status: 'FAILED',
        attempts: 5,
        lastError: 'EmailSendError: Gmail API returned 503',
        nextAttemptAt: expect.any(String),
        sentAt: null,
        createdAt: expect.any(String),
      });
      expect(JSON.stringify(response.body)).not.toContain('SECRET');

      for (const [status, target] of [
        ['QUEUED', queued],
        ['SENT', sent],
      ] as const) {
        const filtered = await request(app.getHttpServer())
          .get('/email-deliveries')
          .query({ status })
          .set('Cookie', admin.cookie)
          .expect(200);
        const ids = (filtered.body.data as Array<{ id: string }>).map(
          (i) => i.id,
        );
        expect(ids).toContain(target.id);
        expect(ids).not.toContain(failed.id);
        expect(JSON.stringify(filtered.body)).not.toContain('SECRET');
      }
    });

    it('caps the list at the newest 200', async () => {
      await prisma.emailOutbox.createMany({
        data: Array.from({ length: 205 }, (_, index) => ({
          toEmail: `${USER_PREFIX}bulk-${index}@rafconsult.test`,
          topic: 'ANNOUNCEMENT' as const,
          subject: `[MARS] US21 bulk ${index}`,
          textBody: 't',
          htmlBody: 'h',
          status: 'FAILED' as const,
          createdAt: new Date(Date.now() - (300 - index) * 1000),
        })),
      });
      const response = await request(app.getHttpServer())
        .get('/email-deliveries?status=FAILED')
        .set('Cookie', admin.cookie)
        .expect(200);
      expect(response.body.data).toHaveLength(200);
      expect(response.body.data[0].subject).toBe('[MARS] US21 bulk 204');
    });

    it('refuses an unknown status with INVALID_STATUS', async () => {
      for (const status of ['SENDING', 'failed', '']) {
        const response = await request(app.getHttpServer())
          .get('/email-deliveries')
          .query({ status })
          .set('Cookie', admin.cookie)
          .expect(400);
        expect(response.body).toMatchObject({
          code: 'INVALID_STATUS',
          message: 'Select a valid status.',
        });
      }
    });

    it('sends a failed email again: only a FAILED row goes back to QUEUED', async () => {
      const failed = await row('FAILED', 'retry', 5);
      const retry = (account: Account, id: string) =>
        request(app.getHttpServer())
          .post(`/email-deliveries/${id}/retry`)
          .set(as(account));

      for (const account of [pm, worker, viewer]) {
        await retry(account, failed.id).expect(403);
      }
      const response = await retry(admin, failed.id).expect(200);

      expect(response.body.message).toBe('Email queued again.');
      expect(response.body.data).toMatchObject({
        id: failed.id,
        status: 'QUEUED',
        attempts: 0,
        lastError: null,
      });
      expect(JSON.stringify(response.body)).not.toContain('SECRET');

      const again = await retry(admin, failed.id).expect(409);
      expect(again.body).toMatchObject({
        code: 'DELIVERY_NOT_FAILED',
        message: 'Only a failed email can be sent again.',
      });
      const sent = await row('SENT', 'retry-sent');
      await retry(admin, sent.id).expect(409);
      await retry(admin, '00000000-0000-4000-8000-000000000000').expect(404);
      const invalid = await retry(admin, 'not-a-uuid').expect(400);
      expect(invalid.body.code).toBe('INVALID_ID');
    });

    it('goes through failure, retries, FAILED, Retry and delivery', async () => {
      const queued = await row('QUEUED', 'flow');
      const failing = vi.spyOn(memory, 'send').mockRejectedValue(
        new EmailSendError('Gmail rejected the message', 'gmail-api', {
          statusCode: 503,
          providerMessage: 'Gmail API returned 503',
        }),
      );
      let now = new Date();
      for (let attempt = 1; attempt <= 5; attempt += 1) {
        await sender.run(undefined, { now, outboxIds: [queued.id] });
        const current = await prisma.emailOutbox.findUniqueOrThrow({
          where: { id: queued.id },
        });
        expect(current.attempts).toBe(attempt);
        expect(current.status).toBe(attempt === 5 ? 'FAILED' : 'QUEUED');
        now = current.nextAttemptAt;
      }
      expect(failing).toHaveBeenCalledTimes(5);

      const list = await request(app.getHttpServer())
        .get('/email-deliveries')
        .set('Cookie', admin.cookie)
        .expect(200);
      const listed = (
        list.body.data as Array<{ id: string; lastError: string }>
      ).find((item) => item.id === queued.id);
      expect(listed?.lastError).toBe('EmailSendError: Gmail API returned 503');

      await request(app.getHttpServer())
        .post(`/email-deliveries/${queued.id}/retry`)
        .set(as(admin))
        .expect(200);
      failing.mockRestore();

      const result = await sender.run(undefined, { outboxIds: [queued.id] });
      expect(result.sent).toBe(1);
      expect(
        (
          await prisma.emailOutbox.findUniqueOrThrow({
            where: { id: queued.id },
          })
        ).status,
      ).toBe('SENT');
      expect(memory.messages.map((message) => message.to)).toEqual([
        `${USER_PREFIX}flow@rafconsult.test`,
      ]);
    });
  });

  describe('notification emails (bridge and sender)', () => {
    it('emails a new task notification through the memory sender', async () => {
      const projectId = await createProject('bridge');
      await addWorker(projectId);
      const taskId = await assignTask(projectId);

      const { bridge: bridged } = await job.runBatch(undefined, {
        projectIds: [projectId],
        outboxIds: [],
      });
      expect(bridged.queued).toBe(1);
      const queued = await prisma.emailOutbox.findFirstOrThrow({
        where: { notification: { projectId, userId: worker.id } },
        include: { notification: true },
      });
      expect(queued.notification?.emailProcessedAt).not.toBeNull();

      const { sender: sent } = await job.runBatch(undefined, {
        projectIds: [projectId],
        outboxIds: [queued.id],
      });
      expect(sent.sent).toBe(1);

      expect(memory.messages).toHaveLength(1);
      const message = memory.messages[0];
      expect(message.to).toBe(worker.email);
      expect(message.subject).toBe(
        `[MARS] New task assigned · ${PREFIX}bridge`,
      );
      const open = links.absolute(`/projects/${projectId}/tasks/${taskId}`);
      expect(message.text).toContain(`Open in MARS: ${open}`);
      expect(message.text).toContain(`Project: ${PREFIX}bridge`);
      expect(message.text).toContain(
        'Action required: Open the task and plan it before the due date.',
      );
      expect(message.html).toContain(`href="${open}"`);
      expect(message.html.match(/<img\b/gi)).toHaveLength(1);
      expect(
        (
          await prisma.emailOutbox.findUniqueOrThrow({
            where: { id: queued.id },
          })
        ).status,
      ).toBe('SENT');
    });

    it('fails a queued email when the user opts out before it is sent', async () => {
      const projectId = await createProject('opt-out-late');
      await addWorker(projectId);
      await assignTask(projectId);
      await bridge.run(undefined, { projectIds: [projectId] });
      const queued = await prisma.emailOutbox.findFirstOrThrow({
        where: { notification: { projectId, userId: worker.id } },
      });
      await request(app.getHttpServer())
        .patch('/me/email-preferences')
        .set(as(worker))
        .send({ taskAssigned: false })
        .expect(200);

      const result = await sender.run(undefined, { outboxIds: [queued.id] });

      expect(result).toMatchObject({ sent: 0, skipped: 1 });
      expect(memory.messages).toHaveLength(0);
      const list = await request(app.getHttpServer())
        .get('/email-deliveries')
        .set('Cookie', admin.cookie)
        .expect(200);
      expect(
        (
          list.body.data as Array<{
            id: string;
            lastError: string;
            attempts: number;
          }>
        ).find((item) => item.id === queued.id),
      ).toMatchObject({
        lastError: 'Skipped: recipient inactive or opted out',
        attempts: 0,
      });
    });

    it('sends nothing when the job is off (AI_JOBS_ENABLED=false)', async () => {
      const projectId = await createProject('off');
      await addWorker(projectId);
      await assignTask(projectId);
      await bridge.run(undefined, { projectIds: [projectId] });

      await job.tick();

      expect(memory.messages).toHaveLength(0);
      expect(
        await prisma.emailOutbox.count({
          where: { userId: worker.id, status: 'QUEUED' },
        }),
      ).toBeGreaterThanOrEqual(1);
    });

    it('creates the in-app notification but no email when the topic is off', async () => {
      await request(app.getHttpServer())
        .patch('/me/email-preferences')
        .set(as(worker))
        .send({ taskAssigned: false })
        .expect(200);
      const projectId = await createProject('opt-out');
      await addWorker(projectId);
      await assignTask(projectId);

      const result = await bridge.run(undefined, { projectIds: [projectId] });

      expect(result).toMatchObject({ queued: 0, skipped: 1 });
      const notifications = await prisma.notification.findMany({
        where: { projectId, userId: worker.id },
      });
      expect(notifications).toHaveLength(1);
      expect(notifications[0].emailProcessedAt).not.toBeNull();
      expect(
        await prisma.emailOutbox.count({
          where: { notificationId: notifications[0].id },
        }),
      ).toBe(0);
    });

    it('skips an inactive user', async () => {
      const projectId = await createProject('inactive');
      const inactive = await createUser('worker-inactive');
      await addWorker(projectId, inactive.id);
      await assignTask(projectId, inactive.id);
      await prisma.user.update({
        where: { id: inactive.id },
        data: { isActive: false },
      });

      const result = await bridge.run(undefined, { projectIds: [projectId] });

      expect(result).toMatchObject({ queued: 0, skipped: 1 });
      expect(
        await prisma.emailOutbox.count({ where: { userId: inactive.id } }),
      ).toBe(0);
    });

    it('turns on a default-off topic once the user chooses it', async () => {
      await request(app.getHttpServer())
        .patch('/me/email-preferences')
        .set(as(worker))
        .send({ projectAssigned: true })
        .expect(200);
      const projectId = await createProject('assigned');
      await request(app.getHttpServer())
        .post(`/projects/${projectId}/members`)
        .set(as(pm))
        .send({ userId: worker.id, projectRole: 'Member' })
        .expect(201);

      const result = await bridge.run(undefined, { projectIds: [projectId] });
      expect(result.queued).toBe(1);
      const queued = await prisma.emailOutbox.findFirstOrThrow({
        where: { notification: { projectId } },
      });
      expect(queued.topic).toBe('PROJECT_ASSIGNED');
      expect(queued.textBody).toContain(
        `Open in MARS: ${links.absolute('/dashboard')}`,
      );
      expect(queued.textBody).toContain('Action required: None.');
    });

    it('never emails an old notification', async () => {
      const projectId = await createProject('old');
      const old = await prisma.notification.create({
        data: {
          userId: worker.id,
          projectId,
          type: 'TASK_ASSIGNED',
          title: 'New task assigned',
          message: 'Old.',
          createdAt: new Date(Date.now() - 30 * 60 * 60 * 1000),
        },
      });
      // A row from before US21 is backfilled as handled and is never looked at.
      const backfilled = await prisma.notification.create({
        data: {
          userId: worker.id,
          projectId,
          type: 'TASK_ASSIGNED',
          title: 'New task assigned',
          message: 'Backfilled.',
          emailProcessedAt: new Date(Date.now() - 60 * 60 * 1000),
        },
      });

      const result = await bridge.run(undefined, { projectIds: [projectId] });

      expect(result).toMatchObject({ queued: 0, expired: 1 });
      expect(
        (await prisma.notification.findUniqueOrThrow({ where: { id: old.id } }))
          .emailProcessedAt,
      ).not.toBeNull();
      expect(
        await prisma.emailOutbox.count({
          where: { notificationId: { in: [old.id, backfilled.id] } },
        }),
      ).toBe(0);
    });
  });

  describe('public route limit', () => {
    it('answers 429 RATE_LIMITED after 120 requests a minute', async () => {
      let limited: request.Response | undefined;
      for (let index = 0; index < 130 && !limited; index += 1) {
        const response = await request(app.getHttpServer())
          .get('/email-preferences/unsubscribe')
          .query({ token: 'garbage' });
        if (response.status === 429) {
          limited = response;
        } else {
          expect(response.status).toBe(400);
        }
      }
      expect(limited?.body).toMatchObject({
        statusCode: 429,
        code: 'RATE_LIMITED',
        message: 'Too many requests. Try again in a minute.',
      });
      expect(limited?.headers['retry-after']).toBe('60');
    });
  });
});
