import { type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { CSRF_HEADER } from '../src/auth/guards/csrf.guard.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SummariesService } from '../src/summaries/summaries.service.js';
import {
  DAILY_SUMMARIES_JOB,
  EVENT_SUMMARIES_JOB,
} from '../src/summaries/daily-summaries.job.js';

describe('US10 activity summaries (e2e)', () => {
  let app: INestApplication<App>;
  let db: PrismaService;
  let projectId: string;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    configureApp(app, module.get(ConfigService));
    await app.init();
    db = app.get(PrismaService);
  });

  afterAll(async () => {
    if (projectId) await db.project.delete({ where: { id: projectId } });
    await app?.close();
  });

  it('saves daily coverage, skips unchanged activity and sends the event digest to the PM', async () => {
    const jobs = app.get(SchedulerRegistry);
    expect(jobs.getCronJob(DAILY_SUMMARIES_JOB)).toBeDefined();
    expect(jobs.getCronJob(EVENT_SUMMARIES_JOB)).toBeDefined();
    const client = request.agent(app.getHttpServer());
    const login = await client
      .post('/auth/login')
      .set(CSRF_HEADER, '1')
      .send({
        email: 'pm@rafconsult.test',
        password: process.env.SEED_PASSWORD,
      })
      .expect(200);
    const ownerId = login.body.user.id;
    const project = await db.project.create({
      data: {
        name: 'US10 Site',
        description: 'Test',
        ownerId,
        startDate: new Date('2026-01-01'),
        endDate: new Date('2030-01-01'),
        budget: 10000,
      },
    });
    projectId = project.id;
    const url = '/projects/' + projectId + '/ai-summaries';
    const invalid = await client
      .post(url)
      .set(CSRF_HEADER, '1')
      .send({ focus: 'UNKNOWN' })
      .expect(400);
    expect(invalid.body).toMatchObject({
      code: 'INVALID_FOCUS',
      message: 'Select a valid summary focus.',
    });
    const first = await client
      .post(url)
      .set(CSRF_HEADER, '1')
      .send({ focus: 'GENERAL' })
      .expect(201);
    expect(first.body.data).toMatchObject({
      source: 'RULES',
      trigger: 'MANUAL',
      focus: 'GENERAL',
      requestedByName: login.body.user.fullName,
      bullets: [
        {
          area: 'PROJECT',
          text: expect.stringMatching(/^No new activity since /),
        },
      ],
    });
    expect(
      await db.notification.count({
        where: { projectId, type: 'AI_SUMMARY_READY' },
      }),
    ).toBe(0);
    const start = new Date(first.body.data.periodEnd).getTime();
    const after = (hours: number) => new Date(start + hours * 3600000);
    const summaries = app.get(SummariesService);
    expect(await summaries.generateDaily(projectId, after(1))).toBeNull();
    await db.project.update({
      where: { id: projectId },
      data: { budget: 12000 },
    });
    await db.milestone.create({
      data: {
        projectId,
        name: 'Site preparation',
        targetDate: after(96),
        createdAt: after(2),
      },
    });
    await db.task.createMany({
      data: Array.from({ length: 6 }, (_, i) => ({
        projectId,
        title: 'Task ' + i,
        priority: 'HIGH' as const,
        assigneeId: ownerId,
        createdBy: ownerId,
        dueDate: after(72),
        createdAt: after(2),
        completedAt: i === 0 ? after(3) : null,
        status: i === 0 ? ('COMPLETED' as const) : ('PENDING' as const),
      })),
    });
    const daily = await summaries.generateDaily(projectId, after(4));
    expect(daily).toBeTruthy();
    const list = await client.get(url).expect(200);
    const saved = list.body.data.find(
      (row: { id: string }) => row.id === daily,
    );
    expect(saved.trigger).toBe('DAILY');
    expect(saved.bullets).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          area: 'TASKS',
          text: expect.stringContaining('6 new, 1 completed'),
        }),
        expect.objectContaining({
          area: 'BUDGET',
          text: expect.stringContaining('12000.00'),
        }),
        expect.objectContaining({
          area: 'MILESTONES',
          text: expect.stringContaining('Site preparation'),
        }),
      ]),
    );
    expect(saved.snapshot).toBeUndefined();
    await db.project.update({
      where: { id: projectId },
      data: { status: 'ON_HOLD' },
    });
    expect(await summaries.generateEvent(projectId, after(5))).toBeNull();
    expect(await summaries.generateDaily(projectId, after(8))).toBeNull();
    const event = await summaries.generateEvent(projectId, after(8));
    expect(event).toBeTruthy();
    expect(await summaries.generateEvent(projectId, after(12))).toBeNull();
    const history = await client.get(url).expect(200);
    expect(history.body.data[0]).toMatchObject({
      id: event,
      trigger: 'EVENT',
      triggerReason: expect.stringContaining('ON_HOLD'),
    });
    const digest = await client.get('/ai-summaries/digest').expect(200);
    expect(digest.body.data).toContainEqual(
      expect.objectContaining({
        projectId,
        summary: expect.objectContaining({ id: event }),
      }),
    );
    expect(
      await db.notification.count({
        where: {
          userId: ownerId,
          projectId,
          type: 'AI_SUMMARY_READY',
          title: 'New project summary',
          message: 'A new summary of US10 Site is ready.',
        },
      }),
    ).toBe(2);
  });

  it('counts persisted manual rows for the local day and serializes the final slot', async () => {
    const client = request.agent(app.getHttpServer());
    const login = await client
      .post('/auth/login')
      .set(CSRF_HEADER, '1')
      .send({
        email: 'pm@rafconsult.test',
        password: process.env.SEED_PASSWORD,
      })
      .expect(200);
    const ownerId = login.body.user.id;
    const project = await db.project.create({
      data: {
        name: 'US10 quota',
        ownerId,
        description: 'test',
        budget: 500,
        startDate: new Date('2026-01-01'),
        endDate: new Date('2030-01-01'),
      },
    });
    const id = project.id;
    try {
      const url = '/projects/' + id + '/ai-summaries';
      const generate = () => client.post(url).set(CSRF_HEADER, '1').send({});
      for (let i = 0; i < 9; i++) await generate().expect(201);
      const pair = await Promise.all([generate(), generate()]);
      expect(pair.map((r) => r.status).sort()).toEqual([201, 429]);
      const capped = await generate().expect(429);
      expect(capped.body.code).toBe('AI_RATE_LIMITED');
      expect(await db.aiSummary.count({ where: { projectId: id } })).toBe(10);
      await db.aiSummary.updateMany({
        where: { projectId: id },
        data: { createdAt: new Date(Date.now() - 86400000) },
      });
      const next = await generate().expect(201);
      expect(next.body.data.focus).toBe('GENERAL');
      const list = await client.get(url).expect(200);
      expect(list.body.data).toHaveLength(10);
      expect(list.body.data[0].id).toBe(next.body.data.id);
      expect(await db.notification.count({ where: { projectId: id } })).toBe(0);
    } finally {
      await db.project.delete({ where: { id } });
    }
  });

  describe('access rules', () => {
    const OTHER_PM_PREFIX = 'us10-pm-';
    const cookies = new Map<string, string>();
    const created: string[] = [];
    let ownProject: string;
    let otherProject: string;
    let archivedProject: string;
    let ownerId: string;
    let otherPmId: string;

    async function login(email: string) {
      const response = await request(app.getHttpServer())
        .post('/auth/login')
        .set(CSRF_HEADER, '1')
        .send({ email, password: process.env.SEED_PASSWORD })
        .expect(200);
      const raw = response.headers['set-cookie'];
      const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
      const token = list.find((c) => c.startsWith('mars_at='));
      if (!token) throw new Error('Login did not set the access cookie');
      cookies.set(email, token.split(';', 1)[0]);
      return response.body.user.id as string;
    }
    const as = (email: string) => cookies.get(email) as string;
    const makeProject = async (name: string, owner: string, extra = {}) => {
      const project = await db.project.create({
        data: {
          name,
          description: 'test',
          ownerId: owner,
          startDate: new Date('2026-01-01'),
          endDate: new Date('2030-01-01'),
          budget: 1000,
          ...extra,
        },
      });
      created.push(project.id);
      return project.id;
    };
    const summaryRow = (projectId: string) =>
      db.aiSummary.create({
        data: {
          projectId,
          trigger: 'DAILY',
          periodStart: new Date(Date.now() - 3600000),
          periodEnd: new Date(),
          bullets: [],
          facts: [],
          snapshot: {
            budget: 1000,
            status: 'ACTIVE',
            endDate: '2030-01-01',
            alertLevel: 'NONE',
            milestones: [],
            overdueTaskIds: [],
          },
          source: 'RULES',
        },
      });

    beforeAll(async () => {
      await db.user.deleteMany({
        where: { email: { startsWith: OTHER_PM_PREFIX } },
      });
      ownerId = await login('pm@rafconsult.test');
      for (const email of [
        'admin@rafconsult.test',
        'worker@rafconsult.test',
        'viewer@rafconsult.test',
      ])
        await login(email);
      const credential = await db.credential.findUniqueOrThrow({
        where: { userId: ownerId },
      });
      const otherEmail = OTHER_PM_PREFIX + Date.now() + '@rafconsult.test';
      const other = await db.user.create({
        data: {
          email: otherEmail,
          fullName: 'US10 Other PM',
          role: 'PROJECT_MANAGER',
          isActive: true,
          credential: { create: { passwordHash: credential.passwordHash } },
        },
      });
      otherPmId = other.id;
      await login(otherEmail);
      cookies.set('other', as(otherEmail));
      ownProject = await makeProject('US10 access own', ownerId);
      otherProject = await makeProject('US10 access other', otherPmId);
      archivedProject = await makeProject('US10 access archived', ownerId, {
        isArchived: true,
      });
      await summaryRow(ownProject);
      await summaryRow(otherProject);
      await summaryRow(archivedProject);
    });

    afterAll(async () => {
      await db.project.deleteMany({ where: { id: { in: created } } });
      await db.user.deleteMany({
        where: { email: { startsWith: OTHER_PM_PREFIX } },
      });
    });

    const send = (
      method: 'get' | 'post',
      path: string,
      cookie: string,
      body: object = {},
    ) => {
      const call = request(app.getHttpServer())
        [method](path)
        .set('Cookie', cookie);
      return method === 'post' ? call.set(CSRF_HEADER, '1').send(body) : call;
    };

    it.each([
      'admin@rafconsult.test',
      'worker@rafconsult.test',
      'viewer@rafconsult.test',
    ])('%s gets 403 FORBIDDEN_ROLE on every summary route', async (email) => {
      const url = '/projects/' + ownProject + '/ai-summaries';
      for (const response of [
        await send('get', url, as(email)),
        await send('post', url, as(email)),
        // The role is checked before the focus.
        await send('post', url, as(email), { focus: 'NOPE' }),
        await send('get', '/ai-summaries/digest', as(email)),
      ]) {
        expect(response.status).toBe(403);
        expect(response.body.code).toBe('FORBIDDEN_ROLE');
      }
    });

    it('returns 404 for another PM project and for an archived project', async () => {
      for (const id of [otherProject, archivedProject]) {
        const url = '/projects/' + id + '/ai-summaries';
        const pm = as('pm@rafconsult.test');
        expect((await send('get', url, pm)).status).toBe(404);
        const posted = await send('post', url, pm);
        expect(posted.status).toBe(404);
        expect(posted.body.code).toBe('NOT_FOUND');
      }
      expect(
        await db.aiSummary.count({ where: { projectId: otherProject } }),
      ).toBe(1);
    });

    it('answers a malformed id with 400 INVALID_ID', async () => {
      const response = await send(
        'get',
        '/projects/not-a-uuid/ai-summaries',
        as('pm@rafconsult.test'),
      );
      expect(response.status).toBe(400);
      expect(response.body.code).toBe('INVALID_ID');
      const posted = await send(
        'post',
        '/projects/not-a-uuid/ai-summaries',
        as('pm@rafconsult.test'),
      );
      expect(posted.status).toBe(400);
      expect(posted.body.code).toBe('INVALID_ID');
    });

    it('trims the focus and rejects a blank one', async () => {
      const url = '/projects/' + ownProject + '/ai-summaries';
      const pm = as('pm@rafconsult.test');
      const ok = await send('post', url, pm, { focus: '  RISKS ' });
      expect(ok.status).toBe(201);
      expect(ok.body.data.focus).toBe('RISKS');
      const blank = await send('post', url, pm, { focus: '   ' });
      expect(blank.status).toBe(400);
      expect(blank.body.code).toBe('INVALID_FOCUS');
    });

    it('limits the digest to the own, non-archived projects', async () => {
      const digest = await send(
        'get',
        '/ai-summaries/digest',
        as('pm@rafconsult.test'),
      );
      expect(digest.status).toBe(200);
      const ids = digest.body.data.map(
        (row: { projectId: string }) => row.projectId,
      );
      expect(ids).toContain(ownProject);
      expect(ids).not.toContain(otherProject);
      expect(ids).not.toContain(archivedProject);
      const other = await send('get', '/ai-summaries/digest', as('other'));
      const otherIds = other.body.data.map(
        (row: { projectId: string }) => row.projectId,
      );
      expect(otherIds).toContain(otherProject);
      expect(otherIds).not.toContain(ownProject);
    });
  });
});
