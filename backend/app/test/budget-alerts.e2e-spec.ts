import { Test, type TestingModule } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { ACCESS_TOKEN_COOKIE } from '../src/auth/auth.types.js';
import { CSRF_HEADER } from '../src/auth/guards/csrf.guard.js';
import { BudgetAlertService } from '../src/budget/budget-alert.service.js';
import { BudgetAlertsJob } from '../src/budget/budget-alerts.job.js';
import { addDays, todayInTimeZone } from '../src/common/date.js';
import type { Prisma } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { deleteTestExpenses } from './support/expense-cleanup.js';

const PASSWORD = process.env.SEED_PASSWORD;
const CSRF = { [CSRF_HEADER]: '1' };
const PREFIX = 'US09 alerts ';
const TIME_ZONE = process.env.APP_TIMEZONE ?? 'Asia/Kuala_Lumpur';
const TODAY = todayInTimeZone(TIME_ZONE);

if (!PASSWORD) {
  throw new Error('SEED_PASSWORD is not set for the e2e suite.');
}

const TEST_PROJECTS: Prisma.ProjectWhereInput = {
  name: { startsWith: PREFIX },
};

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

describe('US09 budget alerts (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let job: BudgetAlertsJob;
  let alertService: BudgetAlertService;
  let pmCookie: string;
  let pmId: string;
  let adminCookie: string;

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

  async function createProject(name: string, budget: number): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/projects')
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({
        name: `${PREFIX}${name}`,
        description: 'US09 budget alert coverage.',
        startDate: addDays(TODAY, -30),
        endDate: addDays(TODAY, 60),
        budget,
      })
      .expect(201);
    return response.body.id as string;
  }

  /** Records an expense through the API; the alert check runs inside it. */
  async function record(
    projectId: string,
    amount: number,
  ): Promise<{ id: string; updatedAt: string }> {
    const response = await request(app.getHttpServer())
      .post(`/projects/${projectId}/expenses`)
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({
        description: `${PREFIX}expense ${amount}`,
        amount,
        expenseDate: TODAY,
        category: 'MATERIALS',
      })
      .expect(201);
    return response.body.data as { id: string; updatedAt: string };
  }

  async function alertsOf(projectId: string) {
    return prisma.notification.findMany({
      where: { projectId, type: 'BUDGET_ALERT' },
      orderBy: { createdAt: 'asc' },
    });
  }

  async function levelOf(projectId: string): Promise<string | undefined> {
    const row = await prisma.budgetAlertState.findUnique({
      where: { projectId },
    });
    return row?.level;
  }

  /**
   * Runs the job's check, but only for `projectIds`: the e2e database is
   * shared, so the job must not write alerts for other suites' projects.
   * `failing` throws for one project, to see that the others still run.
   */
  async function checkOnly(
    projectIds: readonly string[],
    options: { failing?: string; signal?: AbortSignal } = {},
  ): Promise<void> {
    const original = alertService.evaluate.bind(alertService);
    vi.spyOn(alertService, 'evaluate').mockImplementation(async (id) => {
      if (!projectIds.includes(id)) {
        return 'skipped';
      }
      if (id === options.failing) {
        throw new Error('boom');
      }
      return original(id);
    });
    try {
      await job.checkAll(options.signal);
    } finally {
      vi.restoreAllMocks();
    }
  }

  async function cleanup(): Promise<void> {
    await deleteTestExpenses(prisma, { project: TEST_PROJECTS });
    await prisma.notification.deleteMany({ where: { project: TEST_PROJECTS } });
    await prisma.budgetAlertState.deleteMany({
      where: { project: TEST_PROJECTS },
    });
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
    job = app.get(BudgetAlertsJob);
    alertService = app.get(BudgetAlertService);

    ({ cookie: pmCookie, id: pmId } = await login('pm@rafconsult.test'));
    ({ cookie: adminCookie } = await login('admin@rafconsult.test'));
    await cleanup();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    if (prisma) {
      await cleanup();
    }
    if (app) {
      await app.close();
    }
  });

  it('alerts once per level as expenses are recorded, rejected and the budget edited', async () => {
    const projectId = await createProject('main', 100000);

    // 70,000 spent: 30,000 left, no alert.
    await record(projectId, 70000);
    expect(await alertsOf(projectId)).toHaveLength(0);
    expect(await levelOf(projectId)).toBe('NONE');

    // 76,000 spent: 24,000 left. One BELOW_25 alert, there as the POST returns.
    await record(projectId, 6000);
    let alerts = await alertsOf(projectId);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      userId: pmId,
      type: 'BUDGET_ALERT',
      title: 'Budget alert',
      message: `${PREFIX}main: less than 25% of the budget is left (RM 24,000.00 of RM 100,000.00).`,
      readAt: null,
    });
    expect(await levelOf(projectId)).toBe('BELOW_25');

    // 77,000 spent: still BELOW_25, no new alert.
    await record(projectId, 1000);
    expect(await alertsOf(projectId)).toHaveLength(1);

    // 97,000 spent: 3,000 left. One BELOW_10 alert.
    const large = await record(projectId, 20000);
    alerts = await alertsOf(projectId);
    expect(alerts).toHaveLength(2);
    expect(alerts[1].message).toBe(
      `${PREFIX}main: less than 10% of the budget is left (RM 3,000.00 of RM 100,000.00).`,
    );
    expect(await levelOf(projectId)).toBe('BELOW_10');

    // The Admin rejects the 20,000 expense: the level falls, nothing is sent.
    await request(app.getHttpServer())
      .post(`/expenses/${large.id}/reject`)
      .set('Cookie', adminCookie)
      .set(CSRF)
      .send({ expectedUpdatedAt: large.updatedAt, reason: 'Over the limit.' })
      .expect(200);
    expect(await levelOf(projectId)).toBe('BELOW_25');
    // The PM gets the rejection notice, and no new budget alert.
    expect(await alertsOf(projectId)).toHaveLength(2);

    // A budget edit sends nothing by itself...
    await request(app.getHttpServer())
      .patch(`/projects/${projectId}`)
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({ budget: 80000 })
      .expect(200);
    expect(await alertsOf(projectId)).toHaveLength(2);

    // ...the 30-minute check catches it: 77,000 of 80,000 spent.
    await checkOnly([projectId]);
    alerts = await alertsOf(projectId);
    expect(alerts).toHaveLength(3);
    expect(alerts[2].message).toBe(
      `${PREFIX}main: less than 10% of the budget is left (RM 3,000.00 of RM 80,000.00).`,
    );
    expect(await levelOf(projectId)).toBe('BELOW_10');

    // Running it again changes nothing.
    await checkOnly([projectId]);
    expect(await alertsOf(projectId)).toHaveLength(3);
  });

  it('sends one EXHAUSTED alert for a jump past two levels, with a negative remaining', async () => {
    const projectId = await createProject('jump', 1000);

    await record(projectId, 2000);

    const alerts = await alertsOf(projectId);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].message).toBe(
      `${PREFIX}jump: the budget is used up (RM -1,000.00 left of RM 1,000.00).`,
    );
    expect(await levelOf(projectId)).toBe('EXHAUSTED');
  });

  it('alerts again after the level was re-armed by a deleted expense', async () => {
    const projectId = await createProject('rearm', 1000);
    const big = await record(projectId, 950);
    expect(await alertsOf(projectId)).toHaveLength(1);
    expect(await levelOf(projectId)).toBe('BELOW_10');

    await request(app.getHttpServer())
      .delete(`/expenses/${big.id}`)
      .set('Cookie', pmCookie)
      .set(CSRF)
      .expect(200);
    expect(await levelOf(projectId)).toBe('NONE');
    expect(await alertsOf(projectId)).toHaveLength(1);

    await record(projectId, 800);
    const alerts = await alertsOf(projectId);
    expect(alerts).toHaveLength(2);
    expect(alerts[1].message).toContain('less than 25% of the budget is left');
  });

  it('does nothing for a general expense', async () => {
    const before = new Date();
    const states = await prisma.budgetAlertState.count();

    await request(app.getHttpServer())
      .post('/expenses/general')
      .set('Cookie', adminCookie)
      .set(CSRF)
      .send({
        description: `${PREFIX}general`,
        amount: 5000,
        expenseDate: TODAY,
        category: 'OTHER',
      })
      .expect(201);

    expect(await prisma.budgetAlertState.count()).toBe(states);
    expect(
      await prisma.notification.count({
        where: { type: 'BUDGET_ALERT', createdAt: { gte: before } },
      }),
    ).toBe(0);
    await prisma.expense.deleteMany({
      where: { description: `${PREFIX}general` },
    });
  });

  it('skips a tick while AI_JOBS_ENABLED is false, and still checks on a direct call', async () => {
    // Over budget in the database, with no event and so no alert yet.
    const overId = await createProject('tick', 1000);
    await prisma.expense.create({
      data: {
        projectId: overId,
        description: `${PREFIX}tick`,
        amount: '1500.00',
        expenseDate: new Date(`${TODAY}T00:00:00.000Z`),
        category: 'OTHER',
        submittedBy: pmId,
        submittedByName: 'US09 PM',
      },
    });
    // An archived project is never checked.
    const archivedId = await createProject('archived', 1000);
    await prisma.expense.create({
      data: {
        projectId: archivedId,
        description: `${PREFIX}archived`,
        amount: '1500.00',
        expenseDate: new Date(`${TODAY}T00:00:00.000Z`),
        category: 'OTHER',
        submittedBy: pmId,
        submittedByName: 'US09 PM',
      },
    });
    await request(app.getHttpServer())
      .delete(`/projects/${archivedId}`)
      .set('Cookie', pmCookie)
      .set(CSRF)
      .expect(200);

    await expect(job.tick()).resolves.toBeUndefined();
    expect(await alertsOf(overId)).toHaveLength(0);
    expect(await levelOf(overId)).toBeUndefined();

    await checkOnly([overId, archivedId]);
    const alerts = await alertsOf(overId);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].message).toBe(
      `${PREFIX}tick: the budget is used up (RM -500.00 left of RM 1,000.00).`,
    );
    expect(await alertsOf(archivedId)).toHaveLength(0);
    expect(await levelOf(archivedId)).toBeUndefined();
  });

  it('stops a check when the abort signal has fired', async () => {
    const projectId = await createProject('aborted', 1000);
    await prisma.expense.create({
      data: {
        projectId,
        description: `${PREFIX}aborted`,
        amount: '1500.00',
        expenseDate: new Date(`${TODAY}T00:00:00.000Z`),
        category: 'OTHER',
        submittedBy: pmId,
        submittedByName: 'US09 PM',
      },
    });

    const controller = new AbortController();
    controller.abort();
    await checkOnly([projectId], { signal: controller.signal });

    expect(await alertsOf(projectId)).toHaveLength(0);
  });

  it('alerts when PATCH /expenses/:id raises an amount', async () => {
    const projectId = await createProject('patch', 1000);
    const expense = await record(projectId, 500);
    expect(await alertsOf(projectId)).toHaveLength(0);

    await request(app.getHttpServer())
      .patch(`/expenses/${expense.id}`)
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({ amount: 800 })
      .expect(200);

    const alerts = await alertsOf(projectId);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].message).toBe(
      `${PREFIX}patch: less than 25% of the budget is left (RM 200.00 of RM 1,000.00).`,
    );
    expect(await levelOf(projectId)).toBe('BELOW_25');
  });

  it('still records the expense when the alert check throws', async () => {
    const projectId = await createProject('throws', 1000);
    const evaluate = vi
      .spyOn(alertService, 'evaluate')
      .mockRejectedValueOnce(new Error('boom'));

    const response = await request(app.getHttpServer())
      .post(`/projects/${projectId}/expenses`)
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({
        description: `${PREFIX}throws`,
        amount: 900,
        expenseDate: TODAY,
        category: 'MATERIALS',
      });

    expect(response.status).toBe(201);
    expect(evaluate).toHaveBeenCalledTimes(1);
    expect(await alertsOf(projectId)).toHaveLength(0);
    // The next change runs the check again and sends the alert.
    await record(projectId, 1);
    expect(await alertsOf(projectId)).toHaveLength(1);
  });

  it('keeps checking the other projects when one check fails', async () => {
    const ids = [
      await createProject('batch one', 1000),
      await createProject('batch two', 1000),
      await createProject('batch three', 1000),
    ].sort();
    for (const projectId of ids) {
      await prisma.expense.create({
        data: {
          projectId,
          description: `${PREFIX}batch`,
          amount: '1500.00',
          expenseDate: new Date(`${TODAY}T00:00:00.000Z`),
          category: 'OTHER',
          submittedBy: pmId,
          submittedByName: 'US09 PM',
        },
      });
    }

    // The first project in id order fails; the job goes on with the rest.
    await checkOnly(ids, { failing: ids[0] });

    expect(await alertsOf(ids[0])).toHaveLength(0);
    expect(await alertsOf(ids[1])).toHaveLength(1);
    expect(await alertsOf(ids[2])).toHaveLength(1);
  });
});
