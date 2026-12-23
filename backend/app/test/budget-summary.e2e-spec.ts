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
import type { BudgetSummary } from '../src/budget/budget-summary.types.js';
import { trailingMonths } from '../src/budget/progress.rules.js';
import { addDays, todayInTimeZone } from '../src/common/date.js';
import type { DashboardResponse } from '../src/dashboard/dashboard.types.js';
import { EXPENSE_CATEGORIES } from '../src/expenses/expense.types.js';
import type { Prisma } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { deleteTestExpenses } from './support/expense-cleanup.js';

const PASSWORD = process.env.SEED_PASSWORD;
const CSRF = { [CSRF_HEADER]: '1' };
const PREFIX = 'US09 budget ';
const EQUIPMENT_PREFIX = 'US09 EQ ';
const OTHER_PM_PREFIX = 'us09-pm-';
const TIME_ZONE = process.env.APP_TIMEZONE ?? 'Asia/Kuala_Lumpur';
const TODAY = todayInTimeZone(TIME_ZONE);

if (!PASSWORD) {
  throw new Error('SEED_PASSWORD is not set for the e2e suite.');
}

const FORBIDDEN = 'You do not have permission to do this.';
const NOT_FOUND = 'The item was not found.';

const TEST_EXPENSES: Prisma.ExpenseWhereInput = {
  project: { name: { startsWith: PREFIX } },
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

describe('US09 budget summary (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let pmCookie: string;
  let pmId: string;
  let adminCookie: string;
  let workerCookie: string;
  let workerId: string;
  let viewerCookie: string;
  let otherPmCookie: string;

  // Fixture ids.
  let mainId: string;
  let alertId: string;
  let zeroId: string;
  let progressId: string;
  let lateId: string;
  let doneLateId: string;
  let midId: string;
  let yellowId: string;
  let greenId: string;
  let guardId: string;
  let archivedId: string;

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

  /** A project through the API, so the budget goes through its validation. */
  async function createProject(name: string, budget: number): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/projects')
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({
        name: `${PREFIX}${name}`,
        description: 'US09 budget summary coverage.',
        startDate: addDays(TODAY, -30),
        endDate: addDays(TODAY, 60),
        budget,
      })
      .expect(201);
    return response.body.id as string;
  }

  /** A project straight in the database, for dates and statuses the API refuses. */
  async function createProjectDirect(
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
        description: 'US09 budget summary coverage.',
        startDate: dateFrom(fields.startDate),
        endDate: dateFrom(fields.endDate),
        budget: fields.budget ?? 1000,
        status: fields.status ?? 'ACTIVE',
        ownerId: pmId,
      },
    });
    return project.id;
  }

  async function createExpense(
    projectId: string,
    fields: {
      description: string;
      amount: number;
      category?: string;
      expenseDate?: string;
      status?: 'PENDING' | 'APPROVED' | 'REJECTED';
      deleted?: boolean;
    },
  ): Promise<string> {
    const response = await request(app.getHttpServer())
      .post(`/projects/${projectId}/expenses`)
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({
        description: fields.description,
        amount: fields.amount,
        expenseDate: fields.expenseDate ?? TODAY,
        category: fields.category ?? 'MATERIALS',
      })
      .expect(201);
    const id = response.body.data.id as string;

    const data: Prisma.ExpenseUncheckedUpdateInput = {};
    if (fields.status === 'APPROVED') {
      data.status = 'APPROVED';
      data.decidedBy = pmId;
      data.decidedByName = 'US09 decision';
      data.decidedAt = new Date();
    } else if (fields.status === 'REJECTED') {
      data.status = 'REJECTED';
      data.decidedBy = pmId;
      data.decidedByName = 'US09 decision';
      data.decidedAt = new Date();
      data.rejectionReason = 'Not allowed.';
    }
    if (fields.deleted) {
      data.deletedAt = new Date();
    }
    if (Object.keys(data).length > 0) {
      await prisma.expense.update({ where: { id }, data });
    }
    return id;
  }

  async function summaryOf(
    projectId: string,
    cookie = pmCookie,
  ): Promise<BudgetSummary> {
    const response = await get(
      `/projects/${projectId}/budget-summary`,
      cookie,
    ).expect(200);
    return response.body.data as BudgetSummary;
  }

  async function csvOf(projectId: string): Promise<request.Response> {
    return get(`/projects/${projectId}/budget-summary/export`, pmCookie)
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        (res as unknown as NodeJS.ReadableStream).on('data', (chunk: Buffer) =>
          chunks.push(chunk),
        );
        (res as unknown as NodeJS.ReadableStream).on('end', () =>
          callback(null, Buffer.concat(chunks).toString('utf8')),
        );
      })
      .expect(200);
  }

  async function dashboardHealth(projectId: string): Promise<string> {
    const response = await get('/dashboard', pmCookie).expect(200);
    const data = response.body.data as DashboardResponse;
    const card = data.activeProjects?.find((item) => item.id === projectId);
    if (!card) {
      throw new Error('The project is not on the dashboard.');
    }
    return card.healthStatus;
  }

  async function cleanup(): Promise<void> {
    await deleteTestExpenses(prisma, TEST_EXPENSES);
    await prisma.equipmentAssignment.deleteMany({
      where: { equipment: { name: { startsWith: EQUIPMENT_PREFIX } } },
    });
    await prisma.equipment.deleteMany({
      where: { name: { startsWith: EQUIPMENT_PREFIX } },
    });
    await prisma.equipmentType.deleteMany({
      where: { name: { startsWith: EQUIPMENT_PREFIX } },
    });
    await prisma.project.deleteMany({
      where: { name: { startsWith: PREFIX } },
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

    ({ cookie: pmCookie, id: pmId } = await login('pm@rafconsult.test'));
    ({ cookie: adminCookie } = await login('admin@rafconsult.test'));
    ({ cookie: workerCookie, id: workerId } = await login(
      'worker@rafconsult.test',
    ));
    ({ cookie: viewerCookie } = await login('viewer@rafconsult.test'));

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
        fullName: 'US09 Other PM',
        role: 'PROJECT_MANAGER',
        isActive: true,
        credential: { create: { passwordHash: pmCredential.passwordHash } },
      },
    });
    ({ cookie: otherPmCookie } = await login(email));

    await cleanup();

    // The main project: approved 50,000, pending 20,000, rejected 5,000,
    // deleted 3,000, on a budget of 100,000.
    mainId = await createProject('main', 100000);
    await createExpense(mainId, {
      description: `${PREFIX}approved`,
      amount: 50000,
      category: 'MATERIALS',
      status: 'APPROVED',
    });
    await createExpense(mainId, {
      description: `${PREFIX}pending`,
      amount: 20000,
      category: 'LABOUR',
      expenseDate: addDays(TODAY, -45),
    });
    await createExpense(mainId, {
      description: `${PREFIX}rejected`,
      amount: 5000,
      category: 'TRANSPORT',
      status: 'REJECTED',
    });
    await createExpense(mainId, {
      description: `${PREFIX}deleted`,
      amount: 3000,
      category: 'OTHER',
      deleted: true,
    });

    // Equipment on the main project: shown, never deducted.
    const type = await prisma.equipmentType.create({
      data: { name: `${EQUIPMENT_PREFIX}Drill` },
    });
    const openLot = await prisma.equipment.create({
      data: {
        name: `${EQUIPMENT_PREFIX}Open lot`,
        typeId: type.id,
        quantity: 3,
        unitCost: 100.5,
        location: 'US09 store',
        status: 'IN_USE',
      },
    });
    const returnedLot = await prisma.equipment.create({
      data: {
        name: `${EQUIPMENT_PREFIX}Returned lot`,
        typeId: type.id,
        quantity: 5,
        unitCost: 40,
        location: 'US09 store',
      },
    });
    for (const [lot, returnedAt] of [
      [openLot.id, null],
      [returnedLot.id, new Date()],
    ] as const) {
      await prisma.equipmentAssignment.create({
        data: {
          equipmentId: lot,
          projectId: mainId,
          checkedOutById: pmId,
          checkedOutByName: 'US09 PM',
          checkoutDate: dateFrom(addDays(TODAY, -10)),
          returnedAt,
        },
      });
    }

    // BELOW_25: remaining 24,999.99. One expense is older than the 6 months.
    alertId = await createProject('alert', 100000);
    await createExpense(alertId, {
      description: `${PREFIX}alert recent`,
      amount: 74990.01,
      status: 'APPROVED',
    });
    await createExpense(alertId, {
      description: `${PREFIX}alert old`,
      amount: 10,
      expenseDate: addDays(TODAY, -400),
      status: 'APPROVED',
    });

    zeroId = await createProjectDirect('zero', {
      startDate: addDays(TODAY, -5),
      endDate: addDays(TODAY, 5),
      budget: 0,
    });

    // Tasks and milestones. Live tasks: A (done), B (overdue), C (soon),
    // D (later), F (done late). E is deleted and must not count.
    progressId = await createProjectDirect('progress', {
      startDate: addDays(TODAY, -30),
      endDate: addDays(TODAY, 30),
    });
    const [m1, m2] = await Promise.all(
      [
        ['M1 overdue', -3],
        ['M2 completed late', -10],
        ['M3 later', 15],
      ].map(async ([name, offset]) =>
        prisma.milestone.create({
          data: {
            projectId: progressId,
            name: String(name),
            targetDate: dateFrom(addDays(TODAY, Number(offset))),
          },
        }),
      ),
    );
    const task = (
      title: string,
      offset: number,
      status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED',
      extra: { milestoneId?: string; deletedAt?: Date } = {},
    ): Prisma.TaskCreateManyInput => ({
      projectId: progressId,
      title,
      dueDate: dateFrom(addDays(TODAY, offset)),
      priority: 'MEDIUM',
      assigneeId: workerId,
      status,
      createdBy: pmId,
      milestoneId: extra.milestoneId ?? null,
      deletedAt: extra.deletedAt ?? null,
      completedAt: status === 'COMPLETED' ? new Date() : null,
    });
    await prisma.task.createMany({
      data: [
        task('A done', -5, 'COMPLETED', { milestoneId: m1.id }),
        task('B overdue', -2, 'PENDING', { milestoneId: m1.id }),
        task('C soon', 1, 'IN_PROGRESS'),
        task('D later', 20, 'PENDING'),
        task('F done late', -8, 'COMPLETED', { milestoneId: m2.id }),
        task('E deleted', -4, 'PENDING', { deletedAt: new Date() }),
      ],
    });

    lateId = await createProjectDirect('late', {
      startDate: addDays(TODAY, -100),
      endDate: addDays(TODAY, -10),
    });
    doneLateId = await createProjectDirect('done late', {
      startDate: addDays(TODAY, -100),
      endDate: addDays(TODAY, -10),
      status: 'COMPLETED',
    });
    midId = await createProjectDirect('mid', {
      startDate: addDays(TODAY, -10),
      endDate: addDays(TODAY, 30),
    });

    yellowId = await createProjectDirect('yellow', {
      startDate: addDays(TODAY, -5),
      endDate: addDays(TODAY, 30),
    });
    await prisma.task.create({
      data: {
        projectId: yellowId,
        title: 'Due in 2 days',
        dueDate: dateFrom(addDays(TODAY, 2)),
        priority: 'MEDIUM',
        assigneeId: workerId,
        createdBy: pmId,
      },
    });
    greenId = await createProjectDirect('green', {
      startDate: addDays(TODAY, -5),
      endDate: addDays(TODAY, 30),
    });

    // Over budget by exactly RM 1.00, with a formula-looking description.
    guardId = await createProject('guard', 100);
    await createExpense(guardId, {
      description: '=SUM(A1)',
      amount: 101,
      category: 'PERMITS_FEES',
    });

    archivedId = await createProject('archived', 1000);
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

  describe('GET /projects/:projectId/budget-summary', () => {
    it('computes the budget figures from approved and pending expenses', async () => {
      const summary = await summaryOf(mainId);

      expect(summary.projectId).toBe(mainId);
      expect(summary.projectName).toBe(`${PREFIX}main`);
      expect(summary.currency).toBe('RM');
      expect(summary.today).toBe(TODAY);
      expect(summary.budget).toEqual({
        total: 100000,
        approved: 50000,
        pending: 20000,
        spent: 70000,
        remaining: 30000,
        percentUsed: 70,
        remainingPercent: 30,
        alertLevel: 'NONE',
      });
      // The deleted expense is left out; the rejected one is counted.
      expect(summary.expenseCounts).toEqual({
        pending: 1,
        approved: 1,
        rejected: 1,
      });
    });

    it('lists all 8 categories in enum order and 6 months, oldest first', async () => {
      const summary = await summaryOf(mainId);

      expect(summary.byCategory.map((entry) => entry.category)).toEqual([
        ...EXPENSE_CATEGORIES,
      ]);
      expect(summary.byCategory).toEqual(
        EXPENSE_CATEGORIES.map((category) => ({
          category,
          approved: category === 'MATERIALS' ? 50000 : 0,
          pending: category === 'LABOUR' ? 20000 : 0,
          total:
            category === 'MATERIALS'
              ? 50000
              : category === 'LABOUR'
                ? 20000
                : 0,
        })),
      );

      const months = trailingMonths(TODAY.slice(0, 7), 6);
      expect(summary.byMonth.map((entry) => entry.month)).toEqual(months);
      const pendingMonth = addDays(TODAY, -45).slice(0, 7);
      const thisMonth = TODAY.slice(0, 7);
      expect(summary.byMonth).toEqual(
        months.map((month) => ({
          month,
          total:
            (month === thisMonth ? 50000 : 0) +
            (month === pendingMonth ? 20000 : 0),
        })),
      );
    });

    it('keeps the first day of the oldest month in byMonth and drops the day before', async () => {
      const projectId = await createProject('window', 1000);
      const oldest = trailingMonths(TODAY.slice(0, 7), 6)[0];
      await createExpense(projectId, {
        description: `${PREFIX}edge in`,
        amount: 11,
        expenseDate: `${oldest}-01`,
      });
      await createExpense(projectId, {
        description: `${PREFIX}edge out`,
        amount: 7,
        expenseDate: addDays(`${oldest}-01`, -1),
      });

      const summary = await summaryOf(projectId);
      expect(summary.byMonth[0]).toEqual({ month: oldest, total: 11 });
      expect(summary.byMonth.slice(1).every((entry) => entry.total === 0)).toBe(
        true,
      );
      // Both still count toward the budget; only the chart has a window.
      expect(summary.budget.spent).toBe(18);
    });

    it('shows open equipment for information and never deducts it', async () => {
      const summary = await summaryOf(mainId);
      expect(summary.equipment).toEqual({
        assignedQuantity: 3,
        cost: 301.5,
        deducted: false,
      });
      expect(summary.budget.spent).toBe(70000);
      expect(summary.budget.remaining).toBe(30000);
    });

    it('gives BELOW_25 at remaining 24,999.99 and keeps old months out of byMonth', async () => {
      const summary = await summaryOf(alertId);
      expect(summary.budget).toMatchObject({
        total: 100000,
        approved: 75000.01,
        spent: 75000.01,
        remaining: 24999.99,
        alertLevel: 'BELOW_25',
      });
      expect(summary.budget.percentUsed).toBe(75);
      expect(summary.budget.remainingPercent).toBe(25);
      const inWindow = summary.byMonth.reduce(
        (total, entry) => total + entry.total,
        0,
      );
      expect(Math.round(inWindow * 100)).toBe(7499001);
    });

    it('gives NONE and null percentages for a budget of 0 with no expenses', async () => {
      const summary = await summaryOf(zeroId);
      expect(summary.budget).toEqual({
        total: 0,
        approved: 0,
        pending: 0,
        spent: 0,
        remaining: 0,
        percentUsed: null,
        remainingPercent: null,
        alertLevel: 'NONE',
      });
      expect(summary.byCategory).toHaveLength(8);
      expect(summary.byMonth).toHaveLength(6);
      expect(summary.expenseCounts).toEqual({
        pending: 0,
        approved: 0,
        rejected: 0,
      });
      expect(summary.equipment).toEqual({
        assignedQuantity: 0,
        cost: 0,
        deducted: false,
      });
    });

    it('gives EXHAUSTED and a negative remaining when over budget', async () => {
      const summary = await summaryOf(guardId);
      expect(summary.budget).toMatchObject({
        total: 100,
        spent: 101,
        remaining: -1,
        percentUsed: 101,
        remainingPercent: -1,
        alertLevel: 'EXHAUSTED',
      });
    });

    it('computes task progress and milestone counts that add up', async () => {
      const summary = await summaryOf(progressId);
      // Live tasks: A, B, C, D, F. E is deleted. A and F are completed.
      expect(summary.progress).toEqual({
        completionPercent: 40,
        totalTasks: 5,
        completedTasks: 2,
        overdueTasks: 1,
      });
      // M1 overdue, M2 completed late (only completed), M3 on track.
      expect(summary.milestones).toEqual({
        total: 3,
        completed: 1,
        overdue: 1,
        onTrack: 1,
      });
      const { total, completed, overdue, onTrack } = summary.milestones;
      expect(completed + overdue + onTrack).toBe(total);
      expect(summary.timeline.healthStatus).toBe('RED');
    });

    it('computes the timeline of a running project', async () => {
      const summary = await summaryOf(midId);
      expect(summary.timeline).toEqual({
        startDate: addDays(TODAY, -10),
        endDate: addDays(TODAY, 30),
        daysRemaining: 30,
        elapsedPercent: 25,
        isPastEndDate: false,
        healthStatus: 'GREEN',
      });
      expect(summary.progress).toEqual({
        completionPercent: 0,
        totalTasks: 0,
        completedTasks: 0,
        overdueTasks: 0,
      });
      expect(summary.milestones).toEqual({
        total: 0,
        completed: 0,
        overdue: 0,
        onTrack: 0,
      });
    });

    it('computes the timeline of a project past its end date', async () => {
      const late = await summaryOf(lateId);
      expect(late.timeline).toEqual({
        startDate: addDays(TODAY, -100),
        endDate: addDays(TODAY, -10),
        daysRemaining: -10,
        elapsedPercent: 100,
        isPastEndDate: true,
        healthStatus: 'GREEN',
      });
      // A COMPLETED project is never past its end date.
      const done = await summaryOf(doneLateId);
      expect(done.timeline.daysRemaining).toBe(-10);
      expect(done.timeline.elapsedPercent).toBe(100);
      expect(done.timeline.isPastEndDate).toBe(false);
    });

    it('gives the same health as GET /dashboard', async () => {
      for (const [projectId, expected] of [
        [progressId, 'RED'],
        [yellowId, 'YELLOW'],
        [greenId, 'GREEN'],
        [midId, 'GREEN'],
      ] as const) {
        const summary = await summaryOf(projectId);
        expect(summary.timeline.healthStatus).toBe(expected);
        expect(await dashboardHealth(projectId)).toBe(
          summary.timeline.healthStatus,
        );
      }
    });

    it('limits it to the PM of the project', async () => {
      for (const cookie of [adminCookie, workerCookie, viewerCookie]) {
        expectError(
          await get(`/projects/${mainId}/budget-summary`, cookie),
          403,
          'FORBIDDEN_ROLE',
          FORBIDDEN,
        );
      }
      expectError(
        await get(`/projects/${mainId}/budget-summary`, otherPmCookie),
        404,
        'NOT_FOUND',
        NOT_FOUND,
      );
      expectError(
        await get(`/projects/${archivedId}/budget-summary`, pmCookie),
        404,
        'NOT_FOUND',
        NOT_FOUND,
      );
      expectError(
        await get(`/projects/${randomUUID()}/budget-summary`, pmCookie),
        404,
        'NOT_FOUND',
        NOT_FOUND,
      );
      expectError(
        await get('/projects/not-a-uuid/budget-summary', pmCookie),
        400,
        'INVALID_ID',
        'The identifier is not valid.',
      );
      await request(app.getHttpServer())
        .get(`/projects/${mainId}/budget-summary`)
        .expect(401);
    });
  });

  describe('GET /projects/:projectId/budget-summary/export', () => {
    it('sends a CSV attachment with a BOM and CRLF line ends', async () => {
      const response = await csvOf(mainId);

      expect(response.headers['content-type']).toBe('text/csv; charset=utf-8');
      expect(response.headers['content-disposition']).toBe(
        `attachment; filename="project-${mainId}-budget-summary-${TODAY}.csv"`,
      );
      const text = response.body as string;
      expect(text.charCodeAt(0)).toBe(0xfeff);
      expect(text.endsWith('\r\n')).toBe(true);
      expect(text.slice(1).replaceAll('\r\n', '')).not.toMatch(/[\r\n]/);
      expect(text.slice(1).split('\r\n')[0]).toBe(
        '"section","item","detail","value"',
      );
    });

    it('writes the rows in contract order with the right values', async () => {
      const text = (await csvOf(mainId)).body as string;
      const lines = text.slice(1).split('\r\n').slice(0, -1);
      const sections = lines.slice(1).map((line) => line.split(',', 1)[0]);

      // Header, then 8 + 4 + 4 + 6 + 8 + 6 + 1 rows and 3 expenses.
      expect(lines).toHaveLength(1 + 37 + 3);
      expect(sections).toEqual([
        ...Array<string>(8).fill('"Budget"'),
        ...Array<string>(4).fill('"Progress"'),
        ...Array<string>(4).fill('"Milestones"'),
        ...Array<string>(6).fill('"Timeline"'),
        ...Array<string>(8).fill('"Category"'),
        ...Array<string>(6).fill('"Month"'),
        '"Equipment"',
        ...Array<string>(3).fill('"Expense"'),
      ]);

      expect(lines.slice(1, 9)).toEqual([
        '"Budget","Total budget (RM)","","100000.00"',
        '"Budget","Approved (RM)","","50000.00"',
        '"Budget","Pending approval (RM)","","20000.00"',
        '"Budget","Spent: approved + pending (RM)","","70000.00"',
        '"Budget","Remaining (RM)","","30000.00"',
        '"Budget","Used (%)","","70.0"',
        '"Budget","Remaining (%)","","30.0"',
        '"Budget","Alert level","","On budget"',
      ]);
      expect(lines.slice(9, 13)).toEqual([
        '"Progress","Completion (%)","","0"',
        '"Progress","Tasks","","0"',
        '"Progress","Completed tasks","","0"',
        '"Progress","Overdue tasks","","0"',
      ]);
      expect(lines.slice(13, 17)).toEqual([
        '"Milestones","Total","","0"',
        '"Milestones","Completed","","0"',
        '"Milestones","Overdue","","0"',
        '"Milestones","On track","","0"',
      ]);
      expect(lines.slice(17, 23)).toEqual([
        `"Timeline","Start date","","${addDays(TODAY, -30)}"`,
        `"Timeline","End date","","${addDays(TODAY, 60)}"`,
        '"Timeline","Days remaining","","60"',
        '"Timeline","Time elapsed (%)","","33"',
        '"Timeline","Past end date","","No"',
        '"Timeline","Health","","On track"',
      ]);
      expect(lines.slice(23, 31)).toEqual([
        '"Category","Materials (RM)","Approved 50000.00 · Pending 0.00","50000.00"',
        '"Category","Labour (RM)","Approved 0.00 · Pending 20000.00","20000.00"',
        '"Category","Equipment (RM)","Approved 0.00 · Pending 0.00","0.00"',
        '"Category","Subcontractor (RM)","Approved 0.00 · Pending 0.00","0.00"',
        '"Category","Transport (RM)","Approved 0.00 · Pending 0.00","0.00"',
        '"Category","Permits & fees (RM)","Approved 0.00 · Pending 0.00","0.00"',
        '"Category","Professional services (RM)","Approved 0.00 · Pending 0.00","0.00"',
        '"Category","Other (RM)","Approved 0.00 · Pending 0.00","0.00"',
      ]);
      const months = trailingMonths(TODAY.slice(0, 7), 6);
      expect(
        lines
          .slice(31, 37)
          .map((line) => line.split(',').slice(0, 2).join(',')),
      ).toEqual(months.map((month) => `"Month","${month} (RM)"`));
      expect(lines[37]).toBe(
        '"Equipment","Equipment cost, not deducted (RM)","","301.50"',
      );
    });

    it('lists the non-deleted expenses newest first', async () => {
      const text = (await csvOf(mainId)).body as string;
      const expenses = text
        .slice(1)
        .split('\r\n')
        .filter((line) => line.startsWith('"Expense"'));

      // Same date: the later recorded one first; then the older date.
      expect(expenses).toEqual([
        `"Expense","${PREFIX}rejected","${TODAY} · Transport · Rejected","5000.00"`,
        `"Expense","${PREFIX}approved","${TODAY} · Materials · Approved","50000.00"`,
        `"Expense","${PREFIX}pending","${addDays(TODAY, -45)} · Labour · Pending approval","20000.00"`,
      ]);
      expect(text).not.toContain(`${PREFIX}deleted`);
    });

    it('guards a formula in the description and keeps a negative number plain', async () => {
      const text = (await csvOf(guardId)).body as string;
      const lines = text.slice(1).split('\r\n');

      expect(lines).toContain('"Budget","Remaining (RM)","","-1.00"');
      expect(lines).toContain('"Budget","Remaining (%)","","-1.0"');
      expect(lines).toContain('"Budget","Alert level","","Budget used up"');
      expect(lines).toContain(
        `"Expense","'=SUM(A1)","${TODAY} · Permits & fees · Pending approval","101.00"`,
      );
    });

    it('leaves the percentages empty for a budget of 0', async () => {
      const text = (await csvOf(zeroId)).body as string;
      const lines = text.slice(1).split('\r\n');
      expect(lines).toContain('"Budget","Used (%)","",""');
      expect(lines).toContain('"Budget","Remaining (%)","",""');
    });

    it('limits it to the PM of the project', async () => {
      const path = (id: string) => `/projects/${id}/budget-summary/export`;
      for (const cookie of [adminCookie, workerCookie, viewerCookie]) {
        expectError(
          await get(path(mainId), cookie),
          403,
          'FORBIDDEN_ROLE',
          FORBIDDEN,
        );
      }
      expectError(
        await get(path(mainId), otherPmCookie),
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
        await get(path('not-a-uuid'), pmCookie),
        400,
        'INVALID_ID',
        'The identifier is not valid.',
      );
      await request(app.getHttpServer()).get(path(mainId)).expect(401);
    });
  });
});
