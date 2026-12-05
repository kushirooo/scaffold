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

  async function createTask(projectId: string, title = 'Delayed task'): Promise<string> {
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
      message: 'Delay cause logged successfully.',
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

  it('shows filtered history to project members with target and reporter names', async () => {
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

    const response = await request(app.getHttpServer())
      .get(`/projects/${projectId}/delays?category=COMMUNICATION_DELAY&targetType=TASK&targetId=${taskId}`)
      .set('Cookie', workerCookie)
      .expect(200);

    expect(response.body.data).toHaveLength(1);
    expect(response.body.data[0]).toMatchObject({
      projectId,
      targetType: 'TASK',
      targetId: taskId,
      targetTitle: 'History task',
      category: 'COMMUNICATION_DELAY',
      loggedBy: pmId,
      loggedByName: 'Faizal Ibrahim',
    });
  });

  it('rejects non-PM logging, cross-project targets, and targetId without targetType', async () => {
    const projectId = await createProject('authorization');
    await addWorker(projectId);
    const taskId = await createTask(projectId);
    const otherProjectId = await createProject('other project');
    await addWorker(otherProjectId);
    const otherTaskId = await createTask(otherProjectId, 'Other project task');

    await logDelay(
      projectId,
      {
        targetType: 'TASK',
        targetId: taskId,
        category: 'TECHNICAL_ISSUE',
      },
      workerCookie,
    ).expect(403);

    await logDelay(projectId, {
      targetType: 'TASK',
      targetId: otherTaskId,
      category: 'TECHNICAL_ISSUE',
    }).expect(404);

    await request(app.getHttpServer())
      .get(`/projects/${projectId}/delays?targetId=${taskId}`)
      .set('Cookie', pmCookie)
      .expect(400);

    await request(app.getHttpServer())
      .get(`/projects/${projectId}/delays`)
      .set('Cookie', viewerCookie)
      .expect(403);
  });

  it('returns recurring cause analytics and a safe CSV export', async () => {
    const projectId = await createProject('reports');
    await addWorker(projectId);
    const taskId = await createTask(projectId, 'Report task');

    await logDelay(projectId, {
      targetType: 'TASK',
      targetId: taskId,
      category: 'EXTERNAL_FACTOR',
      explanation: '=HYPERLINK("https://example.invalid")',
    }).expect(201);
    await logDelay(projectId, {
      targetType: 'TASK',
      targetId: taskId,
      category: 'EXTERNAL_FACTOR',
    }).expect(201);

    const analytics = await request(app.getHttpServer())
      .get(`/projects/${projectId}/delays/analytics`)
      .set('Cookie', pmCookie)
      .expect(200);

    expect(analytics.body.data).toMatchObject({
      projectId,
      totalDelayLogs: 2,
      recurringPatterns: [
        { category: 'EXTERNAL_FACTOR', targetType: 'TASK', count: 2 },
      ],
    });

    const csv = await request(app.getHttpServer())
      .get(`/projects/${projectId}/delays/export?category=EXTERNAL_FACTOR`)
      .set('Cookie', pmCookie)
      .expect(200);

    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.headers['content-disposition']).toContain('.csv');
    expect(csv.text).toContain('"category","targetType","targetId"');
    expect(csv.text).toContain("'=HYPERLINK(");
  });
});
