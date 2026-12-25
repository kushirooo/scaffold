import { randomUUID } from 'node:crypto';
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
import { DelayIndicatorsService } from '../src/delay-analysis/delay-indicators.service.js';
import { delayFingerprint } from '../src/delay-analysis/delay-analysis.rules.js';
import type { DelayIndicators } from '../src/delay-analysis/delay-analysis.types.js';
import type { Prisma } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { deleteTestExpenses } from './support/expense-cleanup.js';

const PASSWORD = process.env.SEED_PASSWORD;
const CSRF = { [CSRF_HEADER]: '1' };
const PREFIX = 'US11 indicators ';
const OTHER_PM_PREFIX = 'us11-pm-';
const TIME_ZONE = process.env.APP_TIMEZONE ?? 'Asia/Kuala_Lumpur';
const TODAY = todayInTimeZone(TIME_ZONE);
const DAY_MS = 86_400_000;

if (!PASSWORD) {
  throw new Error('SEED_PASSWORD is not set for the e2e suite.');
}

const FORBIDDEN = 'You do not have permission to do this.';
const NOT_FOUND = 'The item was not found.';

const TEST_PROJECTS: Prisma.ProjectWhereInput = {
  name: { startsWith: PREFIX },
};

function dateFrom(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function daysAgo(days: number): Date {
  return new Date(Date.now() - days * DAY_MS);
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

describe('US11 delay indicators (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let pmCookie: string;
  let pmId: string;
  let adminCookie: string;
  let workerCookie: string;
  let workerId: string;
  let workerName: string;
  let viewerCookie: string;
  let otherPmCookie: string;

  let busyId: string;
  let cleanId: string;
  let lateId: string;
  let doneLateId: string;
  let archivedId: string;
  let slabId: string;
  let wireId: string;
  let foundationId: string;
  let roofId: string;
  let overdueIds: string[];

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

  function get(path: string, cookie: string) {
    return request(app.getHttpServer()).get(path).set('Cookie', cookie);
  }

  async function indicatorsOf(
    projectId: string,
    cookie = pmCookie,
  ): Promise<DelayIndicators> {
    const response = await get(
      `/projects/${projectId}/delay-indicators`,
      cookie,
    ).expect(200);
    return response.body.data as DelayIndicators;
  }

  async function createProject(
    name: string,
    fields: {
      startDate: string;
      endDate: string;
      budget?: number;
      status?: 'ACTIVE' | 'ON_HOLD' | 'COMPLETED';
    },
  ): Promise<string> {
    const project = await prisma.project.create({
      data: {
        name: `${PREFIX}${name}`,
        description: 'US11 delay indicator coverage.',
        startDate: dateFrom(fields.startDate),
        endDate: dateFrom(fields.endDate),
        budget: fields.budget ?? 1000,
        status: fields.status ?? 'ACTIVE',
        ownerId: pmId,
      },
    });
    return project.id;
  }

  async function createTask(
    projectId: string,
    title: string,
    dueOffset: number,
    status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED',
    extra: { milestoneId?: string; deleted?: boolean } = {},
  ): Promise<string> {
    const task = await prisma.task.create({
      data: {
        projectId,
        title,
        dueDate: dateFrom(addDays(TODAY, dueOffset)),
        priority: 'MEDIUM',
        assigneeId: workerId,
        status,
        createdBy: pmId,
        milestoneId: extra.milestoneId ?? null,
        completedAt: status === 'COMPLETED' ? new Date() : null,
        deletedAt: extra.deleted ? new Date() : null,
      },
    });
    return task.id;
  }

  async function createMilestone(
    projectId: string,
    name: string,
    targetOffset: number,
  ): Promise<string> {
    const milestone = await prisma.milestone.create({
      data: {
        projectId,
        name,
        targetDate: dateFrom(addDays(TODAY, targetOffset)),
      },
    });
    return milestone.id;
  }

  async function logDelay(
    projectId: string,
    entry: {
      category:
        | 'RESOURCE_SHORTAGE'
        | 'SCOPE_CHANGE'
        | 'EXTERNAL_FACTOR'
        | 'TECHNICAL_ISSUE'
        | 'COMMUNICATION_DELAY'
        | 'OTHER';
      targetType: 'TASK' | 'MILESTONE';
      targetId: string;
      ageDays: number;
    },
  ): Promise<void> {
    await prisma.projectDelayLog.create({
      data: {
        projectId,
        targetType: entry.targetType,
        targetId: entry.targetId,
        category: entry.category,
        targetDateAtLog: dateFrom(TODAY),
        loggedBy: pmId,
        loggedByName: 'US11 PM',
        createdAt: daysAgo(entry.ageDays),
      },
    });
  }

  async function cleanup(): Promise<void> {
    await deleteTestExpenses(prisma, { project: TEST_PROJECTS });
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

    ({ cookie: pmCookie, id: pmId } = await login('pm@rafconsult.test'));
    ({ cookie: adminCookie } = await login('admin@rafconsult.test'));
    ({ cookie: workerCookie, id: workerId } = await login(
      'worker@rafconsult.test',
    ));
    ({ cookie: viewerCookie } = await login('viewer@rafconsult.test'));
    workerName = (
      await prisma.user.findUniqueOrThrow({ where: { id: workerId } })
    ).fullName;

    await prisma.user.deleteMany({
      where: { email: { startsWith: OTHER_PM_PREFIX } },
    });
    const pmCredential = await prisma.credential.findUniqueOrThrow({
      where: { userId: pmId },
    });
    const email = `${OTHER_PM_PREFIX}${Date.now()}@rafconsult.test`;
    await prisma.user.create({
      data: {
        email,
        fullName: 'US11 Other PM',
        role: 'PROJECT_MANAGER',
        isActive: true,
        credential: { create: { passwordHash: pmCredential.passwordHash } },
      },
    });
    ({ cookie: otherPmCookie } = await login(email));

    await cleanup();

    // The busy project: 12 overdue tasks, 2 missed milestones, delay logs,
    // and spending far ahead of progress.
    busyId = await createProject('busy', {
      startDate: addDays(TODAY, -60),
      endDate: addDays(TODAY, 30),
      budget: 1000,
    });
    foundationId = await createMilestone(busyId, 'Foundation complete', -6);
    const earlierId = await createMilestone(busyId, 'Earlier phase', -20);
    roofId = await createMilestone(busyId, 'Roof', -18);

    slabId = await createTask(busyId, 'Pour slab', -16, 'PENDING', {
      milestoneId: foundationId,
    });
    const rebarId = await createTask(
      busyId,
      'Order rebar',
      -12,
      'IN_PROGRESS',
      {
        milestoneId: foundationId,
      },
    );
    wireId = await createTask(busyId, 'Wire the "site"', -3, 'PENDING');
    const fillerIds: string[] = [];
    for (let index = 1; index <= 9; index += 1) {
      fillerIds.push(
        await createTask(busyId, `Filler ${index}`, -1, 'PENDING'),
      );
    }
    overdueIds = [slabId, rebarId, wireId, ...fillerIds];
    await createTask(busyId, 'Done one', -20, 'COMPLETED', {
      milestoneId: earlierId,
    });
    await createTask(busyId, 'Done two', -19, 'COMPLETED', {
      milestoneId: earlierId,
    });
    await createTask(busyId, 'Future work', 10, 'PENDING');
    // A deleted overdue task is not counted.
    await createTask(busyId, 'Deleted late', -30, 'PENDING', { deleted: true });

    await prisma.expense.create({
      data: {
        projectId: busyId,
        description: `${PREFIX}spend`,
        amount: '700.00',
        expenseDate: dateFrom(TODAY),
        category: 'MATERIALS',
        status: 'APPROVED',
        decidedBy: pmId,
        decidedByName: 'US11 decision',
        decidedAt: new Date(),
        submittedBy: pmId,
        submittedByName: 'US11 PM',
      },
    });

    await logDelay(busyId, {
      category: 'RESOURCE_SHORTAGE',
      targetType: 'TASK',
      targetId: slabId,
      ageDays: 2,
    });
    await logDelay(busyId, {
      category: 'RESOURCE_SHORTAGE',
      targetType: 'TASK',
      targetId: slabId,
      ageDays: 5,
    });
    await logDelay(busyId, {
      category: 'SCOPE_CHANGE',
      targetType: 'MILESTONE',
      targetId: foundationId,
      ageDays: 45,
    });
    await logDelay(busyId, {
      category: 'EXTERNAL_FACTOR',
      targetType: 'TASK',
      targetId: rebarId,
      ageDays: 40,
    });

    cleanId = await createProject('clean', {
      startDate: addDays(TODAY, -5),
      endDate: addDays(TODAY, 30),
    });
    lateId = await createProject('late', {
      startDate: addDays(TODAY, -100),
      endDate: addDays(TODAY, -10),
    });
    doneLateId = await createProject('done late', {
      startDate: addDays(TODAY, -100),
      endDate: addDays(TODAY, -10),
      status: 'COMPLETED',
    });

    archivedId = await createProject('archived', {
      startDate: addDays(TODAY, -5),
      endDate: addDays(TODAY, 30),
    });
    await request(app.getHttpServer())
      .delete(`/projects/${archivedId}`)
      .set('Cookie', pmCookie)
      .set(CSRF)
      .expect(200);
  }, 60_000);

  afterAll(async () => {
    if (prisma) {
      await cleanup();
      await prisma.user.deleteMany({
        where: { email: { startsWith: OTHER_PM_PREFIX } },
      });
    }
    if (app) {
      await app.close();
    }
  }, 30_000);

  describe('a project with delays', () => {
    it('returns the full contract payload', async () => {
      const data = await indicatorsOf(busyId);

      expect(data.projectId).toBe(busyId);
      expect(data.today).toBe(TODAY);
      expect(data.hasDelay).toBe(true);
      expect(data.active).toEqual([
        'OVERDUE_TASKS',
        'MISSED_MILESTONES',
        'SPEND_AHEAD_OF_PROGRESS',
        'RECENT_DELAY_LOGS',
      ]);
      expect(data.fingerprint).toMatch(/^[0-9a-f]{64}$/);

      // 15 live tasks, 2 completed: floor(200 / 15) = 13.
      expect(data.schedule).toEqual({
        endDate: addDays(TODAY, 30),
        isPastEndDate: false,
        elapsedPercent: 66,
        completionPercent: 13,
      });
      expect(data.budget).toEqual({
        total: 1000,
        spent: 700,
        remaining: 300,
        percentUsed: 70,
        alertLevel: 'NONE',
        isOverrun: false,
        spendAheadPoints: 57,
        isSpendAheadOfProgress: true,
      });
      expect(data.delayLogs).toEqual({
        total: 4,
        last30Days: 2,
        byCategory: [
          { category: 'RESOURCE_SHORTAGE', count: 2, last30Days: 2 },
          { category: 'SCOPE_CHANGE', count: 1, last30Days: 0 },
          { category: 'EXTERNAL_FACTOR', count: 1, last30Days: 0 },
          { category: 'TECHNICAL_ISSUE', count: 0, last30Days: 0 },
          { category: 'COMMUNICATION_DELAY', count: 0, last30Days: 0 },
          { category: 'OTHER', count: 0, last30Days: 0 },
        ],
        recurring: [
          { category: 'RESOURCE_SHORTAGE', targetType: 'TASK', count: 2 },
        ],
      });
    });

    it('lists overdue tasks worst first, capped at 10, with the full count', async () => {
      const data = await indicatorsOf(busyId);

      expect(data.overdueTasks.count).toBe(12);
      expect(data.overdueTasks.maxDaysLate).toBe(16);
      expect(data.overdueTasks.items).toHaveLength(10);
      expect(data.overdueTasks.items.slice(0, 3)).toEqual([
        {
          id: slabId,
          title: 'Pour slab',
          dueDate: addDays(TODAY, -16),
          daysLate: 16,
          assigneeName: workerName,
          milestoneName: 'Foundation complete',
        },
        expect.objectContaining({
          title: 'Order rebar',
          daysLate: 12,
          milestoneName: 'Foundation complete',
        }),
        {
          id: wireId,
          title: 'Wire the "site"',
          dueDate: addDays(TODAY, -3),
          daysLate: 3,
          assigneeName: workerName,
          milestoneName: null,
        },
      ]);
      // Equal days late: by title.
      expect(
        data.overdueTasks.items.slice(3).map((item) => item.title),
      ).toEqual([1, 2, 3, 4, 5, 6, 7].map((index) => `Filler ${index}`));
    });

    it('lists missed milestones worst first', async () => {
      const data = await indicatorsOf(busyId);

      expect(data.missedMilestones).toEqual({
        count: 2,
        items: [
          {
            id: roofId,
            name: 'Roof',
            targetDate: addDays(TODAY, -18),
            daysLate: 18,
            completionPercent: 0,
          },
          {
            id: foundationId,
            name: 'Foundation complete',
            targetDate: addDays(TODAY, -6),
            daysLate: 6,
            completionPercent: 0,
          },
        ],
      });
    });

    it('gives the analysis the details behind the payload', async () => {
      const snapshot = await app.get(DelayIndicatorsService).snapshot(busyId);

      expect(snapshot.project).toMatchObject({
        id: busyId,
        name: `${PREFIX}busy`,
        status: 'ACTIVE',
        ownerId: pmId,
      });
      expect(snapshot.today).toBe(TODAY);
      expect(snapshot.completionPercent).toBe(13);
      // Not capped like the payload's items.
      expect(snapshot.overdueTasks).toHaveLength(12);
      expect(snapshot.missedMilestones.map((item) => item.name)).toEqual([
        'Roof',
        'Foundation complete',
      ]);
      expect(snapshot.severity).toBe('CRITICAL');
      expect(snapshot.severityReasons).toEqual([
        'Milestone "Roof" is 18 days late.',
      ]);
      expect(snapshot.allowedCauses).toEqual([
        'RESOURCE_SHORTAGE',
        'SCOPE_CHANGE',
        'EXTERNAL_FACTOR',
        'SCHEDULE_SLIPPAGE',
        'BUDGET_PRESSURE',
      ]);
      expect(snapshot.rulePrimaryCause).toBe('RESOURCE_SHORTAGE');
      expect(snapshot.figures.spent.toFixed(2)).toBe('700.00');
      expect(snapshot.categoryStats.map((stat) => stat.total)).toEqual([
        2, 1, 1, 0, 0, 0,
      ]);
      expect(snapshot.recentLogs).toHaveLength(4);
      expect(snapshot.recentLogs[0]).toMatchObject({
        category: 'RESOURCE_SHORTAGE',
        targetType: 'TASK',
        targetTitle: 'Pour slab',
        targetIsDeleted: false,
        explanation: null,
      });
      expect(snapshot.recentLogs[2]).toMatchObject({
        targetType: 'TASK',
        targetTitle: 'Order rebar',
      });
      expect(snapshot.recentLogs[3]).toMatchObject({
        targetType: 'MILESTONE',
        targetTitle: 'Foundation complete',
      });
    });

    it('has a fingerprint of the delay picture, not of its wording', async () => {
      const before = await indicatorsOf(busyId);
      expect(before.fingerprint).toBe(
        delayFingerprint({
          active: before.active,
          overdueTaskIds: overdueIds,
          missedMilestoneIds: [roofId, foundationId],
          alertLevel: 'NONE',
          recentDelayCount: 2,
        }),
      );

      // Renaming a task changes nothing in the picture.
      await prisma.task.update({
        where: { id: wireId },
        data: { title: 'Wire the site, renamed' },
      });
      expect((await indicatorsOf(busyId)).fingerprint).toBe(before.fingerprint);

      // Completing an overdue task does.
      await prisma.task.update({
        where: { id: wireId },
        data: { status: 'COMPLETED', completedAt: new Date() },
      });
      const after = await indicatorsOf(busyId);
      expect(after.overdueTasks.count).toBe(11);
      expect(after.fingerprint).not.toBe(before.fingerprint);
    });
  });

  describe('other projects', () => {
    it('reports nothing for a clean project', async () => {
      const data = await indicatorsOf(cleanId);

      expect(data.hasDelay).toBe(false);
      expect(data.active).toEqual([]);
      expect(data.fingerprint).toMatch(/^[0-9a-f]{64}$/);
      expect(data.overdueTasks).toEqual({
        count: 0,
        maxDaysLate: 0,
        items: [],
      });
      expect(data.missedMilestones).toEqual({ count: 0, items: [] });
      expect(data.budget).toMatchObject({
        total: 1000,
        spent: 0,
        remaining: 1000,
        percentUsed: 0,
        isOverrun: false,
        spendAheadPoints: 0,
        isSpendAheadOfProgress: false,
      });
      expect(data.delayLogs.total).toBe(0);
      expect(data.delayLogs.byCategory).toHaveLength(6);
      expect(data.delayLogs.recurring).toEqual([]);
    });

    it('flags PAST_END_DATE for an active project past its end date', async () => {
      const data = await indicatorsOf(lateId);
      expect(data.active).toEqual(['PAST_END_DATE']);
      expect(data.schedule).toMatchObject({
        endDate: addDays(TODAY, -10),
        isPastEndDate: true,
        elapsedPercent: 100,
      });
    });

    it('does not flag PAST_END_DATE for a COMPLETED project', async () => {
      const data = await indicatorsOf(doneLateId);
      expect(data.hasDelay).toBe(false);
      expect(data.active).toEqual([]);
      expect(data.schedule.isPastEndDate).toBe(false);
      expect(data.schedule.elapsedPercent).toBe(100);
    });
  });

  describe('access', () => {
    it('limits the route to the PM of the project', async () => {
      const path = (id: string) => `/projects/${id}/delay-indicators`;
      for (const cookie of [adminCookie, workerCookie, viewerCookie]) {
        expectError(
          await get(path(busyId), cookie),
          403,
          'FORBIDDEN_ROLE',
          FORBIDDEN,
        );
      }
      expectError(
        await get(path(busyId), otherPmCookie),
        404,
        'NOT_FOUND',
        NOT_FOUND,
      );
      expectError(
        await get(path(archivedId), pmCookie),
        404,
        'NOT_FOUND',
        NOT_FOUND,
      );
      expectError(
        await get(path(randomUUID()), pmCookie),
        404,
        'NOT_FOUND',
        NOT_FOUND,
      );
      expectError(
        await get(path('not-a-uuid'), pmCookie),
        400,
        'INVALID_ID',
        'The identifier is not valid.',
      );
      await request(app.getHttpServer()).get(path(busyId)).expect(401);
    });
  });
});
