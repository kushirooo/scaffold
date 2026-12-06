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
import { PrismaService } from '../src/prisma/prisma.service.js';

const PASSWORD = process.env.SEED_PASSWORD;
const CSRF = { [CSRF_HEADER]: '1' };
const PREFIX = 'US17 test ';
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

describe('US17 project delay logging (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let pmCookie: string;
  let pmId: string;
  let workerCookie: string;
  let workerId: string;
  let viewerCookie: string;
  let adminCookie: string;
  let otherPmCookie: string;

  async function login(email: string): Promise<{ cookie: string; id: string }> {
    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .set(CSRF)
      .send({ email, password: PASSWORD })
      .expect(200);

    return {
      cookie: accessCookie(response),
      id: response.body.user.id as string,
    };
  }

  async function createProject(name: string): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/projects')
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({
        name: `${PREFIX}${name}`,
        description: 'US17 delay API coverage.',
        startDate: TODAY,
        endDate: addDays(TODAY, 90),
        budget: 10000,
      })
      .expect(201);
    return response.body.id as string;
  }

  async function addWorker(projectId: string): Promise<void> {
    await prisma.projectMember.create({
      data: { projectId, userId: workerId, role: 'MEMBER' },
    });
  }

  async function ensureWorker(projectId: string): Promise<void> {
    await prisma.projectMember.upsert({
      where: { projectId_userId: { projectId, userId: workerId } },
      create: { projectId, userId: workerId, role: 'MEMBER' },
      update: {},
    });
  }

  async function createTask(
    projectId: string,
    title = 'Delayed task',
  ): Promise<string> {
    await ensureWorker(projectId);
    const response = await request(app.getHttpServer())
      .post(`/projects/${projectId}/tasks`)
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({
        title,
        dueDate: addDays(TODAY, 7),
        priority: 'HIGH',
        assigneeId: workerId,
      })
      .expect(201);
    return response.body.data.id as string;
  }

  async function createMilestone(projectId: string): Promise<string> {
    const response = await request(app.getHttpServer())
      .post(`/projects/${projectId}/milestones`)
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({ name: 'Delayed milestone', targetDate: addDays(TODAY, 14) })
      .expect(201);
    return response.body.data.id as string;
  }

  function getDelays(projectId: string, cookie = pmCookie, query = '') {
    return request(app.getHttpServer())
      .get(`/projects/${projectId}/delays${query}`)
      .set('Cookie', cookie);
  }

  function getAnalytics(projectId: string, cookie = pmCookie) {
    return request(app.getHttpServer())
      .get(`/projects/${projectId}/delays/analytics`)
      .set('Cookie', cookie);
  }

  function getExport(projectId: string, cookie = pmCookie, query = '') {
    return request(app.getHttpServer())
      .get(`/projects/${projectId}/delays/export${query}`)
      .set('Cookie', cookie);
  }

  function expectError(
    response: request.Response,
    status: number,
    code: string,
    message: string,
  ): void {
    expect(response.status).toBe(status);
    expect(response.body.code).toBe(code);
    expect(response.body.message).toBe(message);
  }

  const NOT_FOUND = 'The item was not found.';
  const FORBIDDEN = 'You do not have permission to do this.';
  const NOT_IN_PROJECT =
    'The selected task or milestone is not in this project.';
  const BAD_TYPE = 'The delay must be for a task or a milestone.';
  const BAD_CATEGORY = 'Select a valid delay category.';

  async function deleteTask(taskId: string): Promise<void> {
    await request(app.getHttpServer())
      .delete(`/tasks/${taskId}`)
      .set('Cookie', pmCookie)
      .set(CSRF)
      .expect(200);
  }

  async function archive(projectId: string): Promise<void> {
    await request(app.getHttpServer())
      .delete(`/projects/${projectId}`)
      .set('Cookie', pmCookie)
      .set(CSRF)
      .expect(200);
  }

  function logDelay(
    projectId: string,
    input: Record<string, unknown>,
    cookie = pmCookie,
  ) {
    return request(app.getHttpServer())
      .post(`/projects/${projectId}/delays`)
      .set('Cookie', cookie)
      .set(CSRF)
      .send(input);
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app, moduleFixture.get(ConfigService));
    await app.init();
    prisma = moduleFixture.get(PrismaService);

    ({ cookie: pmCookie, id: pmId } = await login('pm@rafconsult.test'));
    ({ cookie: workerCookie, id: workerId } = await login(
      'worker@rafconsult.test',
    ));
    ({ cookie: viewerCookie } = await login('viewer@rafconsult.test'));
    ({ cookie: adminCookie } = await login('admin@rafconsult.test'));

    await prisma.user.deleteMany({
      where: { email: { startsWith: 'us17-pm-' } },
    });
    const pmCredential = await prisma.credential.findUniqueOrThrow({
      where: { userId: pmId },
    });
    const email = `us17-pm-${Date.now()}@rafconsult.test`;
    await prisma.user.create({
      data: {
        email,
        fullName: 'US17 Other PM',
        role: 'PROJECT_MANAGER',
        isActive: true,
        credential: {
          create: { passwordHash: pmCredential.passwordHash },
        },
      },
    });
    ({ cookie: otherPmCookie } = await login(email));

    await prisma.project.deleteMany({
      where: { ownerId: pmId, name: { startsWith: PREFIX } },
    });
  });

  afterAll(async () => {
    if (prisma && pmId) {
      await prisma.project.deleteMany({
        where: { ownerId: pmId, name: { startsWith: PREFIX } },
      });
    }
    if (prisma) {
      await prisma.user.deleteMany({
        where: { email: { startsWith: 'us17-pm-' } },
      });
    }
    if (app) {
      await app.close();
    }
  });

  it('logs task and milestone causes with target date and reporter snapshots', async () => {
    const projectId = await createProject('snapshots');
    await addWorker(projectId);
    const taskId = await createTask(projectId);
    const milestoneId = await createMilestone(projectId);

    const taskResponse = await logDelay(projectId, {
      targetType: 'TASK',
      targetId: taskId,
      category: 'RESOURCE_SHORTAGE',
      explanation: '  Supplier delivery was late.  ',
    }).expect(201);

    expect(taskResponse.body).toMatchObject({
      message: 'Delay logged successfully.',
      data: {
        projectId,
        targetType: 'TASK',
        targetId: taskId,
        category: 'RESOURCE_SHORTAGE',
        explanation: 'Supplier delivery was late.',
        targetDateAtLog: addDays(TODAY, 7),
        loggedBy: pmId,
        createdAt: expect.any(String),
      },
    });

    const milestoneResponse = await logDelay(projectId, {
      targetType: 'MILESTONE',
      targetId: milestoneId,
      category: 'SCOPE_CHANGE',
    }).expect(201);
    expect(milestoneResponse.body.data).toMatchObject({
      targetType: 'MILESTONE',
      targetId: milestoneId,
      explanation: null,
      targetDateAtLog: addDays(TODAY, 14),
    });
  });

  it('validates the body with specific codes and messages', async () => {
    const projectId = await createProject('validation');
    const taskId = await createTask(projectId);
    const valid = { targetType: 'TASK', targetId: taskId, category: 'OTHER' };

    expectError(
      await logDelay(projectId, { ...valid, targetType: 'PROJECT' }),
      400,
      'INVALID_TARGET_TYPE',
      BAD_TYPE,
    );
    expectError(
      await logDelay(projectId, { ...valid, category: 'NOPE' }),
      400,
      'INVALID_CATEGORY',
      BAD_CATEGORY,
    );
    expectError(
      await logDelay(projectId, { ...valid, explanation: 'x'.repeat(501) }),
      400,
      'EXPLANATION_TOO_LONG',
      'The explanation must be 500 characters or fewer.',
    );
    await logDelay(projectId, {
      ...valid,
      explanation: 'x'.repeat(500),
    }).expect(201);

    const unknown = await logDelay(projectId, { ...valid, extra: 'field' });
    expect(unknown.status).toBe(400);
    expect(unknown.body.code).toBe('VALIDATION_FAILED');
    expect(unknown.body.message).toBe('property extra should not exist');
  });

  it('rejects missing, foreign and soft-deleted targets with one response', async () => {
    const projectId = await createProject('targets');
    const otherProjectId = await createProject('targets other');
    const otherTaskId = await createTask(otherProjectId, 'Other project task');
    const deletedTaskId = await createTask(projectId, 'Soon deleted');
    await deleteTask(deletedTaskId);

    const targets = [
      otherTaskId,
      deletedTaskId,
      '11111111-1111-4111-8111-111111111111',
    ];
    for (const targetId of targets) {
      expectError(
        await logDelay(projectId, {
          targetType: 'TASK',
          targetId,
          category: 'TECHNICAL_ISSUE',
        }),
        400,
        'TARGET_NOT_IN_PROJECT',
        NOT_IN_PROJECT,
      );
    }
    expectError(
      await logDelay(projectId, {
        targetType: 'MILESTONE',
        targetId: otherTaskId,
        category: 'TECHNICAL_ISSUE',
      }),
      400,
      'TARGET_NOT_IN_PROJECT',
      NOT_IN_PROJECT,
    );
  });

  it('validates list and export filters', async () => {
    const projectId = await createProject('filters');
    const taskId = await createTask(projectId);

    for (const call of [getDelays, getExport]) {
      expectError(
        await call(projectId, pmCookie, `?targetId=${taskId}`),
        400,
        'TARGET_TYPE_REQUIRED',
        'Select a target type to filter by target.',
      );
      expectError(
        await call(projectId, pmCookie, '?category=NOPE'),
        400,
        'INVALID_CATEGORY',
        BAD_CATEGORY,
      );
      expectError(
        await call(projectId, pmCookie, '?targetType=PROJECT'),
        400,
        'INVALID_TARGET_TYPE',
        BAD_TYPE,
      );
    }
  });

  it('enforces roles and ownership', async () => {
    const projectId = await createProject('authorization');
    await addWorker(projectId);
    const taskId = await createTask(projectId);
    const input = {
      targetType: 'TASK',
      targetId: taskId,
      category: 'TECHNICAL_ISSUE',
    };
    await logDelay(projectId, input).expect(201);

    // Worker on the project.
    expectError(
      await logDelay(projectId, input, workerCookie),
      403,
      'FORBIDDEN_ROLE',
      FORBIDDEN,
    );
    await getDelays(projectId, workerCookie).expect(200);
    await getAnalytics(projectId, workerCookie).expect(200);
    expectError(
      await getExport(projectId, workerCookie),
      403,
      'FORBIDDEN_ROLE',
      FORBIDDEN,
    );

    // Admin and viewer.
    for (const cookie of [adminCookie, viewerCookie]) {
      expectError(
        await logDelay(projectId, input, cookie),
        403,
        'FORBIDDEN_ROLE',
        FORBIDDEN,
      );
      expectError(
        await getDelays(projectId, cookie),
        403,
        'FORBIDDEN_ROLE',
        FORBIDDEN,
      );
      expectError(
        await getAnalytics(projectId, cookie),
        403,
        'FORBIDDEN_ROLE',
        FORBIDDEN,
      );
      expectError(
        await getExport(projectId, cookie),
        403,
        'FORBIDDEN_ROLE',
        FORBIDDEN,
      );
    }

    // A PM who does not own the project.
    expectError(
      await logDelay(projectId, input, otherPmCookie),
      404,
      'NOT_FOUND',
      NOT_FOUND,
    );
    for (const call of [getDelays, getAnalytics, getExport]) {
      expectError(
        await call(projectId, otherPmCookie),
        404,
        'NOT_FOUND',
        NOT_FOUND,
      );
    }

    // A worker who is not on the project.
    const strangerProject = await createProject('no worker');
    expectError(
      await getDelays(strangerProject, workerCookie),
      404,
      'NOT_FOUND',
      NOT_FOUND,
    );
    expectError(
      await getAnalytics(strangerProject, workerCookie),
      404,
      'NOT_FOUND',
      NOT_FOUND,
    );
  });

  it('hides archived projects', async () => {
    const projectId = await createProject('archived');
    const taskId = await createTask(projectId);
    await archive(projectId);

    expectError(
      await logDelay(projectId, {
        targetType: 'TASK',
        targetId: taskId,
        category: 'OTHER',
      }),
      404,
      'NOT_FOUND',
      NOT_FOUND,
    );
    for (const call of [getDelays, getAnalytics, getExport]) {
      expectError(await call(projectId), 404, 'NOT_FOUND', NOT_FOUND);
    }
  });

  it('shows filtered history newest first with target flags', async () => {
    const projectId = await createProject('history');
    await addWorker(projectId);
    const taskId = await createTask(projectId, 'History task');
    const milestoneId = await createMilestone(projectId);

    await logDelay(projectId, {
      targetType: 'TASK',
      targetId: taskId,
      category: 'COMMUNICATION_DELAY',
    }).expect(201);
    await logDelay(projectId, {
      targetType: 'MILESTONE',
      targetId: milestoneId,
      category: 'OTHER',
    }).expect(201);
    await logDelay(projectId, {
      targetType: 'TASK',
      targetId: taskId,
      category: 'OTHER',
    }).expect(201);

    const all = await getDelays(projectId, workerCookie).expect(200);
    expect(all.body.data).toHaveLength(3);
    const times = all.body.data.map((row: { createdAt: string }) =>
      Date.parse(row.createdAt),
    );
    expect(times[0]).toBeGreaterThanOrEqual(times[1]);
    expect(times[1]).toBeGreaterThanOrEqual(times[2]);
    expect(
      all.body.data.map((row: { category: string }) => row.category),
    ).toEqual(['OTHER', 'OTHER', 'COMMUNICATION_DELAY']);
    expect(all.body.data[1]).toMatchObject({
      targetType: 'MILESTONE',
      targetTitle: 'Delayed milestone',
      targetIsDeleted: false,
    });

    const filtered = await getDelays(
      projectId,
      workerCookie,
      `?category=COMMUNICATION_DELAY&targetType=TASK&targetId=${taskId}`,
    ).expect(200);
    expect(filtered.body.data).toHaveLength(1);
    expect(filtered.body.data[0]).toMatchObject({
      projectId,
      targetType: 'TASK',
      targetId: taskId,
      targetTitle: 'History task',
      targetIsDeleted: false,
      category: 'COMMUNICATION_DELAY',
      loggedBy: pmId,
      loggedByName: 'Faizal Ibrahim',
    });

    await deleteTask(taskId);
    const after = await getDelays(projectId, pmCookie).expect(200);
    expect(after.body.data).toHaveLength(3);
    const taskRows = after.body.data.filter(
      (row: { targetType: string }) => row.targetType === 'TASK',
    );
    expect(taskRows).toHaveLength(2);
    for (const row of taskRows) {
      expect(row).toMatchObject({
        targetTitle: 'History task',
        targetIsDeleted: true,
      });
    }
  });

  it('returns analytics with trend, top targets and recurring patterns', async () => {
    const projectId = await createProject('analytics');
    await addWorker(projectId);
    const tasks: string[] = [];
    for (let index = 1; index <= 6; index += 1) {
      tasks.push(await createTask(projectId, `Analytics task ${index}`));
    }
    const plan = [0, 0, 0, 1, 1, 2, 3, 4, 5];
    for (const [position, taskIndex] of plan.entries()) {
      await logDelay(projectId, {
        targetType: 'TASK',
        targetId: tasks[taskIndex],
        category: position < 5 ? 'EXTERNAL_FACTOR' : 'OTHER',
      }).expect(201);
    }
    const old = new Date(Date.now() - 35 * 24 * 60 * 60 * 1000);
    await prisma.projectDelayLog.create({
      data: {
        projectId,
        targetType: 'TASK',
        targetId: tasks[5],
        category: 'SCOPE_CHANGE',
        targetDateAtLog: new Date(`${TODAY}T00:00:00.000Z`),
        loggedBy: pmId,
        loggedByName: 'Faizal Ibrahim',
        createdAt: old,
      },
    });

    await deleteTask(tasks[3]);

    for (const cookie of [pmCookie, workerCookie]) {
      const response = await getAnalytics(projectId, cookie).expect(200);
      const data = response.body.data;

      expect(data).toMatchObject({ projectId, totalDelayLogs: 10 });
      expect(data.monthlyTrend).toHaveLength(6);
      const months = data.monthlyTrend.map(
        (row: { month: string }) => row.month,
      );
      expect([...months].sort()).toEqual(months);
      const currentMonth = TODAY.slice(0, 7);
      const oldMonth = todayInTimeZone(TIME_ZONE, old).slice(0, 7);
      expect(months[5]).toBe(currentMonth);
      const count = (month: string): number =>
        data.monthlyTrend.find((row: { month: string }) => row.month === month)
          .count;
      if (oldMonth === currentMonth) {
        expect(count(currentMonth)).toBe(10);
      } else {
        expect(count(currentMonth)).toBe(9);
        expect(count(oldMonth)).toBe(1);
      }

      expect(data.topTargets).toHaveLength(5);
      const deletedEntry = data.topTargets.find(
        (row: { targetId: string }) => row.targetId === tasks[3],
      );
      expect(deletedEntry).toMatchObject({
        targetTitle: 'Analytics task 4',
        targetIsDeleted: true,
        count: 1,
      });
      expect(data.topTargets[0]).toEqual({
        targetType: 'TASK',
        targetId: tasks[0],
        targetTitle: 'Analytics task 1',
        targetIsDeleted: false,
        count: 3,
      });
      // task 6 has 2 logs (one old); its latest log is the newest overall.
      expect(
        data.topTargets.map((row: { targetTitle: string }) => row.targetTitle),
      ).toEqual([
        'Analytics task 1',
        'Analytics task 6',
        'Analytics task 2',
        'Analytics task 5',
        'Analytics task 4',
      ]);

      const categories = Object.fromEntries(
        data.categoryCounts.map((row: { category: string; count: number }) => [
          row.category,
          row.count,
        ]),
      );
      expect(categories).toMatchObject({
        EXTERNAL_FACTOR: 5,
        OTHER: 4,
        SCOPE_CHANGE: 1,
        TECHNICAL_ISSUE: 0,
      });
      expect(data.targetTypeCounts).toEqual([
        { targetType: 'TASK', count: 10 },
        { targetType: 'MILESTONE', count: 0 },
      ]);
      expect(data.recurringPatterns).toEqual([
        { category: 'EXTERNAL_FACTOR', targetType: 'TASK', count: 5 },
        { category: 'OTHER', targetType: 'TASK', count: 4 },
      ]);
    }
  });

  it('counts a log made at 00:30 on the 1st (KL) in the current month', async () => {
    if (TIME_ZONE !== 'Asia/Kuala_Lumpur') {
      return;
    }
    const projectId = await createProject('month boundary');
    const taskId = await createTask(projectId);
    const [year, month] = TODAY.split('-').map(Number);
    // Asia/Kuala_Lumpur is UTC+8 with no DST: 00:30 local = 16:30 UTC the day before.
    const boundary = new Date(Date.UTC(year, month - 1, 1, 0, 30) - 8 * 3600e3);
    expect(boundary.toISOString().slice(11, 16)).toBe('16:30');
    await prisma.projectDelayLog.create({
      data: {
        projectId,
        targetType: 'TASK',
        targetId: taskId,
        category: 'OTHER',
        targetDateAtLog: new Date(`${TODAY}T00:00:00.000Z`),
        loggedBy: pmId,
        loggedByName: 'Faizal Ibrahim',
        createdAt: boundary,
      },
    });

    const response = await getAnalytics(projectId).expect(200);
    const trend = response.body.data.monthlyTrend as Array<{
      month: string;
      count: number;
    }>;
    const previous = new Date(Date.UTC(year, month - 2, 1));
    const previousKey = `${previous.getUTCFullYear()}-${String(previous.getUTCMonth() + 1).padStart(2, '0')}`;
    const currentKey = `${year}-${String(month).padStart(2, '0')}`;
    expect(trend[5]).toEqual({ month: currentKey, count: 1 });
    expect(trend[4]).toEqual({ month: previousKey, count: 0 });
  });

  it('exposes Content-Disposition to browsers via CORS', async () => {
    const origin = process.env.CORS_ORIGINS?.split(',')[0]?.trim();
    if (!origin) {
      return;
    }
    const projectId = await createProject('cors');
    const response = await getExport(projectId)
      .set('Origin', origin)
      .expect(200);
    expect(response.headers['access-control-expose-headers']).toContain(
      'Content-Disposition',
    );
  });

  it('exports a safe CSV with the deleted flag', async () => {
    const projectId = await createProject('reports');
    const taskId = await createTask(projectId, 'Report task');

    await logDelay(projectId, {
      targetType: 'TASK',
      targetId: taskId,
      category: 'EXTERNAL_FACTOR',
      explanation: '=HYPERLINK("https://example.invalid")',
    }).expect(201);
    await deleteTask(taskId);

    const csv = await getExport(
      projectId,
      pmCookie,
      '?category=EXTERNAL_FACTOR',
    ).expect(200);

    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.headers['content-disposition']).toContain('attachment');
    expect(csv.headers['content-disposition']).toContain('.csv');
    const [header, row] = csv.text.replace('\uFEFF', '').split('\r\n');
    expect(header).toContain('"targetTitle","targetIsDeleted","explanation"');
    expect(row).toContain('"Report task","true"');
    expect(row).toContain(`"'=HYPERLINK(`);
  });
});
