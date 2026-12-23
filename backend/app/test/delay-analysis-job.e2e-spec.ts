import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AiJobRunner } from '../src/ai/ai-job-runner.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { ACCESS_TOKEN_COOKIE } from '../src/auth/auth.types.js';
import { CSRF_HEADER } from '../src/auth/guards/csrf.guard.js';
import { addDays, todayInTimeZone } from '../src/common/date.js';
import { DelayAnalysisJob } from '../src/delay-analysis/delay-analysis.job.js';
import { DelayIndicatorsService } from '../src/delay-analysis/delay-indicators.service.js';
import type { Prisma } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { deleteTestExpenses } from './support/expense-cleanup.js';

const PASSWORD = process.env.SEED_PASSWORD;
const CSRF = { [CSRF_HEADER]: '1' };
const PREFIX = 'US11 job ';
const TIME_ZONE = process.env.APP_TIMEZONE ?? 'Asia/Kuala_Lumpur';
const TODAY = todayInTimeZone(TIME_ZONE);
const HOUR_MS = 3_600_000;

if (!PASSWORD) {
  throw new Error('SEED_PASSWORD is not set for the e2e suite.');
}

const TEST_PROJECTS: Prisma.ProjectWhereInput = {
  name: { startsWith: PREFIX },
};

function dateFrom(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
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

describe('US11 automatic delay analyses (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let job: DelayAnalysisJob;
  let pmCookie: string;
  let pmId: string;
  let workerId: string;

  let delayedId: string;
  let secondId: string;
  let cleanId: string;
  let completedId: string;
  let archivedId: string;
  let mine: string[];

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

  async function createProject(
    name: string,
    status: 'ACTIVE' | 'COMPLETED' = 'ACTIVE',
  ): Promise<string> {
    const project = await prisma.project.create({
      data: {
        name: `${PREFIX}${name}`,
        description: 'US11 automatic analysis coverage.',
        startDate: dateFrom(addDays(TODAY, -60)),
        endDate: dateFrom(addDays(TODAY, 60)),
        budget: 1000,
        status,
        ownerId: pmId,
      },
    });
    return project.id;
  }

  async function createOverdueTask(
    projectId: string,
    title: string,
    daysLate: number,
  ): Promise<void> {
    await prisma.task.create({
      data: {
        projectId,
        title,
        dueDate: dateFrom(addDays(TODAY, -daysLate)),
        priority: 'MEDIUM',
        assigneeId: workerId,
        createdBy: pmId,
      },
    });
  }

  /**
   * Runs the job's check on the real query, keeping only this suite's
   * projects: the e2e database is shared, so the job must not analyse the
   * projects of other suites.
   */
  async function runAuto(now: Date, signal?: AbortSignal) {
    const original = prisma.project.findMany.bind(prisma.project);
    const spy = vi
      .spyOn(prisma.project, 'findMany')
      // Same arguments, same result shape: only the rows are narrowed.
      .mockImplementation(((args: Prisma.ProjectFindManyArgs) =>
        original(args).then((rows) =>
          rows.filter((row) => mine.includes(row.id)),
        )) as typeof prisma.project.findMany);
    try {
      return await job.runAuto(signal, now);
    } finally {
      spy.mockRestore();
    }
  }

  async function analysesOf(projectId: string) {
    return prisma.delayAnalysis.findMany({
      where: { projectId },
      orderBy: { createdAt: 'asc' },
    });
  }

  async function readyNotifications(projectId: string) {
    return prisma.notification.findMany({
      where: { projectId, type: 'DELAY_ANALYSIS_READY' },
      orderBy: { createdAt: 'asc' },
    });
  }

  async function cleanup(): Promise<void> {
    await deleteTestExpenses(prisma, { project: TEST_PROJECTS });
    await prisma.notification.deleteMany({ where: { project: TEST_PROJECTS } });
    await prisma.project.deleteMany({ where: TEST_PROJECTS });
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    configureApp(app, moduleFixture.get(ConfigService));
    await app.init();
    prisma = moduleFixture.get(PrismaService);
    job = app.get(DelayAnalysisJob);

    ({ cookie: pmCookie, id: pmId } = await login('pm@rafconsult.test'));
    workerId = (
      await prisma.user.findUniqueOrThrow({
        where: { email: 'worker@rafconsult.test' },
      })
    ).id;
    await cleanup();

    delayedId = await createProject('delayed');
    await createOverdueTask(delayedId, 'Pour slab', 5);
    secondId = await createProject('second');
    await createOverdueTask(secondId, 'Lay bricks', 3);
    cleanId = await createProject('clean');
    completedId = await createProject('completed', 'COMPLETED');
    await createOverdueTask(completedId, 'Old task', 9);
    archivedId = await createProject('archived');
    await createOverdueTask(archivedId, 'Archived task', 9);
    await request(app.getHttpServer())
      .delete(`/projects/${archivedId}`)
      .set('Cookie', pmCookie)
      .set(CSRF)
      .expect(200);
    mine = [delayedId, secondId, cleanId, completedId, archivedId];
  }, 60_000);

  afterAll(async () => {
    if (prisma) {
      await cleanup();
    }
    await app?.close();
  }, 30_000);

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('analyses a delayed project once and tells the PM', async () => {
    // Only the delayed project and the clean one are in play for this run.
    const result = await runAuto(new Date());

    expect(result.failed).toEqual([]);
    const rows = await analysesOf(delayedId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      trigger: 'AUTO',
      severity: 'MEDIUM',
      source: 'RULES',
      model: null,
      requestedBy: null,
      requestedByName: null,
    });
    expect(result.created).toContain(rows[0].id);

    const notifications = await readyNotifications(delayedId);
    expect(notifications).toHaveLength(1);
    expect(notifications[0]).toMatchObject({
      userId: pmId,
      type: 'DELAY_ANALYSIS_READY',
      title: 'Delay analysis ready',
      message: `Medium delay risk in ${PREFIX}delayed. Open the analysis to see the causes and suggestions.`,
      readAt: null,
    });
  });

  it('skips a clean project, a COMPLETED project and an archived project', async () => {
    const result = await runAuto(new Date());

    expect(result.skipped).toContainEqual({
      projectId: cleanId,
      reason: 'NO_DELAY',
    });
    for (const projectId of [cleanId, completedId, archivedId]) {
      expect(await analysesOf(projectId)).toEqual([]);
      expect(await readyNotifications(projectId)).toEqual([]);
    }
    const touched = [
      ...result.created,
      ...result.skipped.map((item) => item.projectId),
      ...result.failed,
    ];
    expect(touched).not.toContain(completedId);
    expect(touched).not.toContain(archivedId);
  });

  it('skips a project whose picture has not changed', async () => {
    const before = await analysesOf(delayedId);

    const result = await runAuto(new Date());

    expect(result.skipped).toContainEqual({
      projectId: delayedId,
      reason: 'SAME_FINGERPRINT',
    });
    expect(await analysesOf(delayedId)).toHaveLength(before.length);
    expect(await readyNotifications(delayedId)).toHaveLength(1);
  });

  it('waits 6 hours after a changed picture, then analyses again', async () => {
    const [first] = await analysesOf(delayedId);
    await createOverdueTask(delayedId, 'Wire the site', 2);

    const tooSoon = await runAuto(
      new Date(first.createdAt.getTime() + 5 * HOUR_MS + 59 * 60_000),
    );
    expect(tooSoon.skipped).toContainEqual({
      projectId: delayedId,
      reason: 'TOO_SOON',
    });
    expect(await analysesOf(delayedId)).toHaveLength(1);
    expect(await readyNotifications(delayedId)).toHaveLength(1);

    const later = await runAuto(
      new Date(first.createdAt.getTime() + 6 * HOUR_MS),
    );
    const rows = await analysesOf(delayedId);
    expect(rows).toHaveLength(2);
    expect(later.created).toContain(rows[1].id);
    expect(rows[1].fingerprint).not.toBe(rows[0].fingerprint);
    expect(await readyNotifications(delayedId)).toHaveLength(2);
  });

  it('does nothing when the signal has already fired', async () => {
    const before = await prisma.delayAnalysis.count({
      where: { projectId: { in: mine } },
    });
    const controller = new AbortController();
    controller.abort();

    const result = await runAuto(
      new Date(Date.now() + 48 * HOUR_MS),
      controller.signal,
    );

    expect(result).toEqual({ created: [], skipped: [], failed: [] });
    expect(
      await prisma.delayAnalysis.count({ where: { projectId: { in: mine } } }),
    ).toBe(before);
  });

  it('keeps going when one project fails', async () => {
    // A project that no earlier run has analysed.
    const thirdId = await createProject('third');
    await createOverdueTask(thirdId, 'Fit doors', 4);
    mine.push(thirdId);
    const indicators = app.get(DelayIndicatorsService);
    const original = indicators.snapshot.bind(indicators);
    vi.spyOn(indicators, 'snapshot').mockImplementation(async (id, now) => {
      if (id === delayedId) {
        throw new Error('boom');
      }
      return original(id, now);
    });

    const result = await runAuto(new Date());

    expect(result.failed).toEqual([delayedId]);
    const rows = await analysesOf(thirdId);
    expect(rows).toHaveLength(1);
    expect(result.created).toContain(rows[0].id);
    expect(await readyNotifications(thirdId)).toHaveLength(1);
  });

  it('is skipped by the runner while AI_JOBS_ENABLED is false', async () => {
    const before = await prisma.delayAnalysis.count({
      where: { projectId: { in: mine } },
    });
    const run = vi.spyOn(app.get(AiJobRunner), 'run');

    await job.tick();

    expect(run).toHaveBeenCalledTimes(1);
    expect(await run.mock.results[0].value).toBe('skipped-disabled');
    expect(
      await prisma.delayAnalysis.count({ where: { projectId: { in: mine } } }),
    ).toBe(before);
  });

  it('sends no notification for a manual analysis', async () => {
    const before = await readyNotifications(secondId);

    const response = await request(app.getHttpServer())
      .post(`/projects/${secondId}/delay-analyses`)
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({})
      .expect(201);

    expect(response.body.data.trigger).toBe('MANUAL');
    expect(await readyNotifications(secondId)).toHaveLength(before.length);
  });
});
