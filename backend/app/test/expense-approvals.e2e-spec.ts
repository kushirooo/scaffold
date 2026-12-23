import { randomUUID } from 'node:crypto';
import { Test, type TestingModule } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { MockInstance } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { ACCESS_TOKEN_COOKIE } from '../src/auth/auth.types.js';
import { CSRF_HEADER } from '../src/auth/guards/csrf.guard.js';
import { addDays, todayInTimeZone } from '../src/common/date.js';
import {
  EXPENSE_CHANGED,
  type ExpenseChange,
  type ExpenseChangedPayload,
} from '../src/expenses/expense-events.js';
import type { Prisma } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { deleteTestExpenses } from './support/expense-cleanup.js';

const PASSWORD = process.env.SEED_PASSWORD;
const CSRF = { [CSRF_HEADER]: '1' };
const PREFIX = 'US08 approvals ';
const OTHER_ADMIN_PREFIX = 'us08-admin-';
const TIME_ZONE = process.env.APP_TIMEZONE ?? 'Asia/Kuala_Lumpur';
const TODAY = todayInTimeZone(TIME_ZONE);

if (!PASSWORD) {
  throw new Error('SEED_PASSWORD is not set for the e2e suite.');
}

const NOT_FOUND = 'The item was not found.';
const FORBIDDEN = 'You do not have permission to do this.';
const NOT_PENDING = 'This expense has already been approved or rejected.';
const CHANGED =
  'This expense changed after you opened it. Reload it and check it again.';
const LOCKED = 'An approved expense cannot be changed.';
const STAMP_MESSAGE = 'Send the updatedAt value you last saw.';
const REASON_REQUIRED = 'Enter a reason for rejecting this expense.';
const REASON_TOO_LONG = 'The reason must be 500 characters or fewer.';
const DESCRIPTION = `${PREFIX}Cement, 200 bags`;

const TEST_EXPENSES: Prisma.ExpenseWhereInput = {
  OR: [
    { project: { name: { startsWith: PREFIX } } },
    { description: { startsWith: PREFIX } },
  ],
};

interface ExpenseBody {
  id: string;
  projectId: string | null;
  status: string;
  isLocked: boolean;
  description: string;
  decidedBy: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
  updatedAt: string;
}

interface QueueItem extends ExpenseBody {
  project: {
    id: string;
    name: string;
    budget: number;
    spent: number;
    remaining: number;
    alertLevel: string;
  } | null;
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

describe('US08 expense approvals (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let pmCookie: string;
  let pmId: string;
  let adminCookie: string;
  let adminId: string;
  let adminName: string;
  let otherAdminCookie: string;
  let workerCookie: string;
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

  async function createProject(name: string, budget = 10000): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/projects')
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({
        name: `${PREFIX}${name}`,
        description: 'US08 approval API coverage.',
        startDate: TODAY,
        endDate: addDays(TODAY, 90),
        budget,
      })
      .expect(201);
    return response.body.id as string;
  }

  function post(path: string, cookie: string, payload: object) {
    return request(app.getHttpServer())
      .post(path)
      .set('Cookie', cookie)
      .set(CSRF)
      .send(payload);
  }

  function get(path: string, cookie: string) {
    return request(app.getHttpServer()).get(path).set('Cookie', cookie);
  }

  function patchExpense(
    expenseId: string,
    cookie: string,
    payload: Record<string, unknown>,
  ) {
    return request(app.getHttpServer())
      .patch(`/expenses/${expenseId}`)
      .set('Cookie', cookie)
      .set(CSRF)
      .send(payload);
  }

  function deleteExpense(expenseId: string, cookie: string) {
    return request(app.getHttpServer())
      .delete(`/expenses/${expenseId}`)
      .set('Cookie', cookie)
      .set(CSRF);
  }

  function approveCall(
    expenseId: string,
    cookie: string,
    expectedUpdatedAt: unknown,
  ) {
    return post(`/expenses/${expenseId}/approve`, cookie, {
      expectedUpdatedAt,
    });
  }

  function rejectCall(
    expenseId: string,
    cookie: string,
    payload: Record<string, unknown>,
  ) {
    return post(`/expenses/${expenseId}/reject`, cookie, payload);
  }

  async function createExpense(
    projectId: string,
    overrides: Record<string, unknown> = {},
  ): Promise<ExpenseBody> {
    const response = await post(`/projects/${projectId}/expenses`, pmCookie, {
      description: DESCRIPTION,
      amount: 4250,
      expenseDate: TODAY,
      category: 'MATERIALS',
      ...overrides,
    }).expect(201);
    return response.body.data as ExpenseBody;
  }

  async function createGeneral(
    cookie: string,
    overrides: Record<string, unknown> = {},
  ): Promise<ExpenseBody> {
    const response = await post('/expenses/general', cookie, {
      description: `${PREFIX}General supplies`,
      amount: 80,
      expenseDate: TODAY,
      category: 'OTHER',
      ...overrides,
    }).expect(201);
    return response.body.data as ExpenseBody;
  }

  async function approveOk(expense: ExpenseBody): Promise<ExpenseBody> {
    const response = await approveCall(
      expense.id,
      adminCookie,
      expense.updatedAt,
    ).expect(200);
    return response.body.data as ExpenseBody;
  }

  async function queue(
    query: string,
    cookie = adminCookie,
  ): Promise<QueueItem[]> {
    const response = await get(`/expenses/approvals${query}`, cookie).expect(
      200,
    );
    return response.body.data as QueueItem[];
  }

  async function notificationsFor(projectId: string, type: string) {
    return prisma.notification.findMany({
      where: { projectId, type: type as 'EXPENSE_APPROVED' },
    });
  }

  async function cleanup(): Promise<void> {
    await deleteTestExpenses(prisma, TEST_EXPENSES);
    await prisma.notification.deleteMany({
      where: { project: { name: { startsWith: PREFIX } } },
    });
    if (pmId) {
      await prisma.project.deleteMany({
        where: { ownerId: pmId, name: { startsWith: PREFIX } },
      });
    }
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
    ({ cookie: adminCookie, id: adminId } = await login(
      'admin@rafconsult.test',
    ));
    ({ cookie: workerCookie } = await login('worker@rafconsult.test'));
    ({ cookie: viewerCookie } = await login('viewer@rafconsult.test'));
    adminName = (
      await prisma.user.findUniqueOrThrow({ where: { id: adminId } })
    ).fullName;

    await prisma.user.deleteMany({
      where: { email: { startsWith: OTHER_ADMIN_PREFIX } },
    });
    const adminCredential = await prisma.credential.findUniqueOrThrow({
      where: { userId: adminId },
    });
    const email = `${OTHER_ADMIN_PREFIX}${Date.now()}@rafconsult.test`;
    await prisma.user.create({
      data: {
        email,
        fullName: 'US08 Other Admin',
        role: 'ADMIN',
        isActive: true,
        credential: { create: { passwordHash: adminCredential.passwordHash } },
      },
    });
    ({ cookie: otherAdminCookie } = await login(email));

    await cleanup();
  });

  afterAll(async () => {
    if (prisma) {
      await cleanup();
      await prisma.user.deleteMany({
        where: { email: { startsWith: OTHER_ADMIN_PREFIX } },
      });
    }
    if (app) {
      await app.close();
    }
  });

  describe('GET /expenses/approvals', () => {
    it('gives the Admin the contract shape, and 403 to every other role', async () => {
      const projectId = await createProject('queue shape');
      const expense = await createExpense(projectId);

      const items = await queue(`?projectId=${projectId}`);
      expect(items).toHaveLength(1);
      expect(items[0]).toEqual({
        id: expense.id,
        projectId,
        projectName: `${PREFIX}queue shape`,
        description: DESCRIPTION,
        amount: 4250,
        expenseDate: TODAY,
        category: 'MATERIALS',
        status: 'PENDING',
        isLocked: false,
        submittedBy: pmId,
        submittedByName: expect.any(String),
        decidedBy: null,
        decidedByName: null,
        decidedAt: null,
        rejectionReason: null,
        receipt: null,
        createdAt: expense.createdAt,
        updatedAt: expense.updatedAt,
        project: {
          id: projectId,
          name: `${PREFIX}queue shape`,
          budget: 10000,
          spent: 4250,
          remaining: 5750,
          alertLevel: 'NONE',
        },
      });

      for (const cookie of [pmCookie, workerCookie, viewerCookie]) {
        expectError(
          await get('/expenses/approvals', cookie),
          403,
          'FORBIDDEN_ROLE',
          FORBIDDEN,
        );
      }
    });

    it('defaults to PENDING', async () => {
      const projectId = await createProject('queue default');
      const pending = await createExpense(projectId);
      const decided = await createExpense(projectId);
      await approveOk(decided);

      const items = await queue('');
      expect(items.every((item) => item.status === 'PENDING')).toBe(true);
      expect(items.map((item) => item.id)).toContain(pending.id);
      expect(items.map((item) => item.id)).not.toContain(decided.id);
    });

    it('orders PENDING oldest first', async () => {
      const projectId = await createProject('queue pending order');
      const first = await createExpense(projectId, { amount: 1 });
      const second = await createExpense(projectId, { amount: 2 });
      const third = await createExpense(projectId, { amount: 3 });

      const items = await queue(`?status=PENDING&projectId=${projectId}`);
      expect(items.map((item) => item.id)).toEqual([
        first.id,
        second.id,
        third.id,
      ]);
    });

    it('orders APPROVED and REJECTED by decision time, newest first', async () => {
      const projectId = await createProject('queue decided order');
      const first = await createExpense(projectId, { amount: 1 });
      const second = await createExpense(projectId, { amount: 2 });
      const third = await createExpense(projectId, { amount: 3 });
      await approveOk(first);
      await approveOk(third);
      await approveOk(second);

      const approved = await queue(`?status=APPROVED&projectId=${projectId}`);
      expect(approved.map((item) => item.id)).toEqual([
        second.id,
        third.id,
        first.id,
      ]);
      expect(approved.every((item) => item.isLocked)).toBe(true);

      const fourth = await createExpense(projectId, { amount: 4 });
      const fifth = await createExpense(projectId, { amount: 5 });
      await rejectCall(fourth.id, adminCookie, {
        expectedUpdatedAt: fourth.updatedAt,
        reason: 'First no.',
      }).expect(200);
      await rejectCall(fifth.id, adminCookie, {
        expectedUpdatedAt: fifth.updatedAt,
        reason: 'Second no.',
      }).expect(200);
      const rejected = await queue(`?status=REJECTED&projectId=${projectId}`);
      expect(rejected.map((item) => item.id)).toEqual([fifth.id, fourth.id]);
      expect(rejected[0].rejectionReason).toBe('Second no.');

      const everyApproved = await queue('?status=APPROVED');
      expect(everyApproved.length).toBeLessThanOrEqual(200);
    });

    it('leaves out deleted expenses and archived-project expenses', async () => {
      const projectId = await createProject('queue hidden');
      const kept = await createExpense(projectId);
      const deleted = await createExpense(projectId);
      await deleteExpense(deleted.id, pmCookie).expect(200);

      const archivedId = await createProject('queue archived');
      const inArchived = await createExpense(archivedId);
      await request(app.getHttpServer())
        .delete(`/projects/${archivedId}`)
        .set('Cookie', pmCookie)
        .set(CSRF)
        .expect(200);

      const ids = (await queue('')).map((item) => item.id);
      expect(ids).toContain(kept.id);
      expect(ids).not.toContain(deleted.id);
      expect(ids).not.toContain(inArchived.id);
      expect(await queue(`?projectId=${projectId}`)).toHaveLength(1);
      expect(await queue(`?projectId=${archivedId}`)).toEqual([]);
    });

    it('includes general expenses with project null', async () => {
      const general = await createGeneral(adminCookie);

      const items = await queue('');
      const item = items.find((entry) => entry.id === general.id);
      expect(item).toBeDefined();
      expect(item?.project).toBeNull();
      expect(item?.projectId).toBeNull();
      expect(item?.status).toBe('PENDING');
    });

    it('filters by projectId', async () => {
      const first = await createProject('queue filter one');
      const second = await createProject('queue filter two');
      const inFirst = await createExpense(first);
      const inSecond = await createExpense(second);

      expect((await queue(`?projectId=${first}`)).map((i) => i.id)).toEqual([
        inFirst.id,
      ]);
      expect((await queue(`?projectId=${second}`)).map((i) => i.id)).toEqual([
        inSecond.id,
      ]);
    });

    it('gives 400 for a bad projectId or a bad status', async () => {
      expectError(
        await get('/expenses/approvals?projectId=not-a-uuid', adminCookie),
        400,
        'INVALID_ID',
        'The identifier is not valid.',
      );
      expectError(
        await get('/expenses/approvals?status=DONE', adminCookie),
        400,
        'INVALID_STATUS',
        'Select a valid status.',
      );
    });

    it('counts pending and approved in project.spent, not rejected or deleted', async () => {
      const projectId = await createProject('queue spent');
      const pending = await createExpense(projectId, { amount: 100 });
      const approved = await createExpense(projectId, { amount: 200 });
      const rejected = await createExpense(projectId, { amount: 400 });
      const deleted = await createExpense(projectId, { amount: 800 });
      await approveOk(approved);
      await rejectCall(rejected.id, adminCookie, {
        expectedUpdatedAt: rejected.updatedAt,
        reason: 'Not allowed.',
      }).expect(200);
      await deleteExpense(deleted.id, pmCookie).expect(200);

      const [item] = await queue(`?projectId=${projectId}`);
      expect(item.id).toBe(pending.id);
      expect(item.project).toMatchObject({
        budget: 10000,
        spent: 300,
        remaining: 9700,
        alertLevel: 'NONE',
      });
      const [decided] = await queue(`?status=REJECTED&projectId=${projectId}`);
      expect(decided.project?.spent).toBe(300);
    });

    it('reports the alert level from the exact figures', async () => {
      const projectId = await createProject('queue alert');
      await createExpense(projectId, { amount: 9200 });

      const [item] = await queue(`?projectId=${projectId}`);
      expect(item.project).toMatchObject({
        spent: 9200,
        remaining: 800,
        alertLevel: 'BELOW_10',
      });
    });
  });

  describe('POST /expenses/:expenseId/approve', () => {
    it('approves, locks, and tells the PM once', async () => {
      const projectId = await createProject('approve');
      const expense = await createExpense(projectId);

      const response = await approveCall(
        expense.id,
        adminCookie,
        expense.updatedAt,
      );
      expect(response.status).toBe(200);
      expect(response.body.message).toBe('Expense approved.');
      expect(response.body.data).toMatchObject({
        id: expense.id,
        status: 'APPROVED',
        isLocked: true,
        decidedBy: adminId,
        decidedByName: adminName,
        rejectionReason: null,
      });
      expect(Date.parse(response.body.data.decidedAt)).not.toBeNaN();

      const notifications = await notificationsFor(
        projectId,
        'EXPENSE_APPROVED',
      );
      expect(notifications).toHaveLength(1);
      expect(notifications[0]).toMatchObject({
        userId: pmId,
        type: 'EXPENSE_APPROVED',
        title: 'Expense approved',
        message: `"${DESCRIPTION}" (RM 4,250.00) was approved.`,
        readAt: null,
      });
      expect(await notificationsFor(projectId, 'EXPENSE_REJECTED')).toEqual([]);
    });

    it('lets exactly one of two Admins win a simultaneous approval', async () => {
      const projectId = await createProject('approve race');
      const expense = await createExpense(projectId);

      const [first, second] = await Promise.all([
        approveCall(expense.id, adminCookie, expense.updatedAt),
        approveCall(expense.id, otherAdminCookie, expense.updatedAt),
      ]);
      const statuses = [first.status, second.status].sort();
      expect(statuses).toEqual([200, 409]);
      const loser = first.status === 409 ? first : second;
      expectError(loser, 409, 'EXPENSE_NOT_PENDING', NOT_PENDING);

      expect(
        await notificationsFor(projectId, 'EXPENSE_APPROVED'),
      ).toHaveLength(1);
    });

    it('gives 409 EXPENSE_CHANGED when the PM edited it after the Admin looked', async () => {
      const projectId = await createProject('approve stale');
      const expense = await createExpense(projectId);
      const [seen] = await queue(`?projectId=${projectId}`);
      expect(seen.updatedAt).toBe(expense.updatedAt);

      await patchExpense(expense.id, pmCookie, { amount: 4300 }).expect(200);

      expectError(
        await approveCall(expense.id, adminCookie, seen.updatedAt),
        409,
        'EXPENSE_CHANGED',
        CHANGED,
      );
      const row = await prisma.expense.findUniqueOrThrow({
        where: { id: expense.id },
      });
      expect(row.status).toBe('PENDING');
      expect(await notificationsFor(projectId, 'EXPENSE_APPROVED')).toEqual([]);

      const [fresh] = await queue(`?projectId=${projectId}`);
      await approveCall(expense.id, adminCookie, fresh.updatedAt).expect(200);
    });

    it('gives 409 EXPENSE_NOT_PENDING for an expense already decided', async () => {
      const projectId = await createProject('approve decided');
      const expense = await createExpense(projectId);
      const approved = await approveOk(expense);

      expectError(
        await approveCall(expense.id, adminCookie, expense.updatedAt),
        409,
        'EXPENSE_NOT_PENDING',
        NOT_PENDING,
      );
      expectError(
        await approveCall(expense.id, adminCookie, approved.updatedAt),
        409,
        'EXPENSE_NOT_PENDING',
        NOT_PENDING,
      );
      expect(
        await notificationsFor(projectId, 'EXPENSE_APPROVED'),
      ).toHaveLength(1);
    });

    it('gives 404 for a deleted expense, an unknown id and an archived project', async () => {
      const projectId = await createProject('approve missing');
      const deleted = await createExpense(projectId);
      await deleteExpense(deleted.id, pmCookie).expect(200);
      expectError(
        await approveCall(deleted.id, adminCookie, deleted.updatedAt),
        404,
        'NOT_FOUND',
        NOT_FOUND,
      );

      expectError(
        await approveCall(
          randomUUID(),
          adminCookie,
          '2026-12-10T03:20:02.481Z',
        ),
        404,
        'NOT_FOUND',
        NOT_FOUND,
      );

      const archivedId = await createProject('approve archived');
      const inArchived = await createExpense(archivedId);
      await request(app.getHttpServer())
        .delete(`/projects/${archivedId}`)
        .set('Cookie', pmCookie)
        .set(CSRF)
        .expect(200);
      expectError(
        await approveCall(inArchived.id, adminCookie, inArchived.updatedAt),
        404,
        'NOT_FOUND',
        NOT_FOUND,
      );
      const row = await prisma.expense.findUniqueOrThrow({
        where: { id: inArchived.id },
      });
      expect(row.status).toBe('PENDING');
    });

    it('gives 403 to a PM, a Worker and a Viewer before any lookup', async () => {
      const projectId = await createProject('approve roles');
      const expense = await createExpense(projectId);

      for (const cookie of [pmCookie, workerCookie, viewerCookie]) {
        expectError(
          await approveCall(expense.id, cookie, expense.updatedAt),
          403,
          'FORBIDDEN_ROLE',
          FORBIDDEN,
        );
        // An unknown id is still 403, not 404.
        expectError(
          await approveCall(randomUUID(), cookie, expense.updatedAt),
          403,
          'FORBIDDEN_ROLE',
          FORBIDDEN,
        );
      }
      const row = await prisma.expense.findUniqueOrThrow({
        where: { id: expense.id },
      });
      expect(row.status).toBe('PENDING');
    });

    it('gives 400 for a missing or invalid expectedUpdatedAt', async () => {
      const projectId = await createProject('approve stamp');
      const expense = await createExpense(projectId);

      for (const value of [undefined, '', 'yesterday', '2026-12-10', 42]) {
        expectError(
          await approveCall(expense.id, adminCookie, value),
          400,
          'VALIDATION_FAILED',
          STAMP_MESSAGE,
        );
      }
      expectError(
        await post('/expenses/not-a-uuid/approve', adminCookie, {
          expectedUpdatedAt: expense.updatedAt,
        }),
        400,
        'INVALID_ID',
        'The identifier is not valid.',
      );
    });

    it('approves a general expense the same Admin recorded, with no notification', async () => {
      const before = new Date();
      const general = await createGeneral(adminCookie, {
        description: `${PREFIX}General approve`,
      });

      const response = await approveCall(
        general.id,
        adminCookie,
        general.updatedAt,
      ).expect(200);
      expect(response.body.message).toBe('Expense approved.');
      expect(response.body.data).toMatchObject({
        projectId: null,
        status: 'APPROVED',
        isLocked: true,
        decidedBy: adminId,
      });
      const sent = await prisma.notification.count({
        where: {
          createdAt: { gte: before },
          message: { contains: `${PREFIX}General approve` },
        },
      });
      expect(sent).toBe(0);
    });

    it('locks the expense: edit, delete and both receipt routes give 409', async () => {
      const projectId = await createProject('approve locked');
      const expense = await createExpense(projectId);
      await approveOk(expense);

      expectError(
        await patchExpense(expense.id, pmCookie, { amount: 1 }),
        409,
        'EXPENSE_LOCKED',
        LOCKED,
      );
      expectError(
        await deleteExpense(expense.id, pmCookie),
        409,
        'EXPENSE_LOCKED',
        LOCKED,
      );
      expectError(
        await request(app.getHttpServer())
          .post(`/expenses/${expense.id}/receipt`)
          .set('Cookie', pmCookie)
          .set(CSRF)
          .attach('file', Buffer.from('%PDF-1.4\n% fake receipt\n'), {
            filename: 'us08approvals-receipt.pdf',
            contentType: 'application/pdf',
          }),
        409,
        'EXPENSE_LOCKED',
        LOCKED,
      );
      expectError(
        await request(app.getHttpServer())
          .delete(`/expenses/${expense.id}/receipt`)
          .set('Cookie', pmCookie)
          .set(CSRF),
        409,
        'EXPENSE_LOCKED',
        LOCKED,
      );
      const row = await prisma.expense.findUniqueOrThrow({
        where: { id: expense.id },
      });
      expect(row.deletedAt).toBeNull();
      expect(row.status).toBe('APPROVED');
    });
  });

  describe('POST /expenses/:expenseId/reject', () => {
    it('gives 400 REJECTION_REASON_REQUIRED for a missing or blank reason', async () => {
      const projectId = await createProject('reject reason');
      const expense = await createExpense(projectId);
      const stamp = expense.updatedAt;

      for (const payload of [
        { expectedUpdatedAt: stamp },
        { expectedUpdatedAt: stamp, reason: '' },
        { expectedUpdatedAt: stamp, reason: '   ' },
        { expectedUpdatedAt: stamp, reason: null },
      ]) {
        expectError(
          await rejectCall(expense.id, adminCookie, payload),
          400,
          'REJECTION_REASON_REQUIRED',
          REASON_REQUIRED,
        );
      }
      expectError(
        await rejectCall(expense.id, adminCookie, {
          expectedUpdatedAt: stamp,
          reason: 'r'.repeat(501),
        }),
        400,
        'VALIDATION_FAILED',
        REASON_TOO_LONG,
      );
      expectError(
        await rejectCall(expense.id, adminCookie, {
          expectedUpdatedAt: 'later',
          reason: 'Fine reason.',
        }),
        400,
        'VALIDATION_FAILED',
        STAMP_MESSAGE,
      );

      // A reason of exactly 500 characters is accepted.
      await rejectCall(expense.id, adminCookie, {
        expectedUpdatedAt: stamp,
        reason: 'r'.repeat(500),
      }).expect(200);
    });

    it('rejects, stores the reason, tells the PM, and lets the PM resubmit', async () => {
      const projectId = await createProject('reject');
      const expense = await createExpense(projectId);

      const response = await rejectCall(expense.id, adminCookie, {
        expectedUpdatedAt: expense.updatedAt,
        reason: '  The receipt total does not match the amount. ',
      });
      expect(response.status).toBe(200);
      expect(response.body.message).toBe('Expense rejected.');
      expect(response.body.data).toMatchObject({
        id: expense.id,
        status: 'REJECTED',
        isLocked: false,
        decidedBy: adminId,
        decidedByName: adminName,
        rejectionReason: 'The receipt total does not match the amount.',
      });
      expect(Date.parse(response.body.data.decidedAt)).not.toBeNaN();

      const notifications = await notificationsFor(
        projectId,
        'EXPENSE_REJECTED',
      );
      expect(notifications).toHaveLength(1);
      expect(notifications[0]).toMatchObject({
        userId: pmId,
        type: 'EXPENSE_REJECTED',
        title: 'Expense rejected',
        message: `"${DESCRIPTION}" (RM 4,250.00) was rejected: The receipt total does not match the amount.`,
      });
      expect(await notificationsFor(projectId, 'EXPENSE_APPROVED')).toEqual([]);

      // The rejected expense no longer counts toward spent.
      expect(await queue(`?projectId=${projectId}`)).toEqual([]);

      const edited = await patchExpense(expense.id, pmCookie, {
        amount: 4200,
      }).expect(200);
      expect(edited.body.data).toMatchObject({
        status: 'PENDING',
        amount: 4200,
        decidedBy: null,
        decidedByName: null,
        decidedAt: null,
        rejectionReason: null,
      });
      const [back] = await queue(`?projectId=${projectId}`);
      expect(back.id).toBe(expense.id);
      expect(back.project?.spent).toBe(4200);
    });

    it('cuts a long description and reason to 120 characters in the notification', async () => {
      const projectId = await createProject('reject long');
      const description = `${PREFIX}${'d'.repeat(200)}`.slice(0, 300);
      const expense = await createExpense(projectId, {
        description,
        amount: 1234567.5,
      });

      await rejectCall(expense.id, adminCookie, {
        expectedUpdatedAt: expense.updatedAt,
        reason: 'r'.repeat(300),
      }).expect(200);

      const [notification] = await notificationsFor(
        projectId,
        'EXPENSE_REJECTED',
      );
      expect(notification.message).toBe(
        `"${description.slice(0, 120)}" (RM 1,234,567.50) was rejected: ${'r'.repeat(120)}`,
      );
    });

    it('gives 409 for a decided or edited expense, 404 for a deleted one', async () => {
      const projectId = await createProject('reject conflicts');
      const decided = await createExpense(projectId);
      await approveOk(decided);
      expectError(
        await rejectCall(decided.id, adminCookie, {
          expectedUpdatedAt: decided.updatedAt,
          reason: 'Too late.',
        }),
        409,
        'EXPENSE_NOT_PENDING',
        NOT_PENDING,
      );

      const edited = await createExpense(projectId);
      await patchExpense(edited.id, pmCookie, { amount: 5 }).expect(200);
      expectError(
        await rejectCall(edited.id, adminCookie, {
          expectedUpdatedAt: edited.updatedAt,
          reason: 'Stale view.',
        }),
        409,
        'EXPENSE_CHANGED',
        CHANGED,
      );

      const deleted = await createExpense(projectId);
      await deleteExpense(deleted.id, pmCookie).expect(200);
      expectError(
        await rejectCall(deleted.id, adminCookie, {
          expectedUpdatedAt: deleted.updatedAt,
          reason: 'Gone.',
        }),
        404,
        'NOT_FOUND',
        NOT_FOUND,
      );
      expect(await notificationsFor(projectId, 'EXPENSE_REJECTED')).toEqual([]);
    });

    it('gives 403 to a PM, a Worker and a Viewer', async () => {
      const projectId = await createProject('reject roles');
      const expense = await createExpense(projectId);

      for (const cookie of [pmCookie, workerCookie, viewerCookie]) {
        expectError(
          await rejectCall(expense.id, cookie, {
            expectedUpdatedAt: expense.updatedAt,
            reason: 'Not mine to decide.',
          }),
          403,
          'FORBIDDEN_ROLE',
          FORBIDDEN,
        );
      }
      const row = await prisma.expense.findUniqueOrThrow({
        where: { id: expense.id },
      });
      expect(row.status).toBe('PENDING');
    });

    it('rejects a general expense with no notification', async () => {
      const general = await createGeneral(adminCookie, {
        description: `${PREFIX}General reject`,
      });
      const before = new Date();

      const response = await rejectCall(general.id, otherAdminCookie, {
        expectedUpdatedAt: general.updatedAt,
        reason: 'Not a company cost.',
      }).expect(200);
      expect(response.body.data).toMatchObject({
        projectId: null,
        status: 'REJECTED',
        decidedByName: 'US08 Other Admin',
      });
      expect(
        await prisma.notification.count({
          where: {
            createdAt: { gte: before },
            message: { contains: `${PREFIX}General reject` },
          },
        }),
      ).toBe(0);
    });
  });

  describe('expense.changed events', () => {
    const PDF = Buffer.from('%PDF-1.4\n% fake receipt\n');
    let emitAsync: MockInstance<EventEmitter2['emitAsync']>;

    /** The `expense.changed` payloads emitted since the last `forget()`. */
    function changes(): ExpenseChangedPayload[] {
      return emitAsync.mock.calls
        .filter(([event]) => event === EXPENSE_CHANGED)
        .map(([, payload]) => payload as ExpenseChangedPayload);
    }

    function forget(): void {
      emitAsync.mockClear();
    }

    function expectOne(
      expenseId: string,
      projectId: string | null,
      change: ExpenseChange,
    ): void {
      expect(changes()).toEqual([{ expenseId, projectId, change }]);
      forget();
    }

    function uploadReceipt(expenseId: string, cookie = pmCookie) {
      return request(app.getHttpServer())
        .post(`/expenses/${expenseId}/receipt`)
        .set('Cookie', cookie)
        .set(CSRF);
    }

    beforeAll(() => {
      emitAsync = vi.spyOn(app.get(EventEmitter2), 'emitAsync');
    });

    beforeEach(() => {
      forget();
    });

    afterAll(() => {
      emitAsync.mockRestore();
    });

    it('emits one event per committed project expense change', async () => {
      const projectId = await createProject('events project');

      const created = await createExpense(projectId);
      expectOne(created.id, projectId, 'CREATED');

      await patchExpense(created.id, pmCookie, { amount: 12 }).expect(200);
      expectOne(created.id, projectId, 'UPDATED');

      await uploadReceipt(created.id)
        .attach('file', PDF, {
          filename: 'us08approvals-events.pdf',
          contentType: 'application/pdf',
        })
        .expect(200);
      expectOne(created.id, projectId, 'RECEIPT_ADDED');

      await request(app.getHttpServer())
        .delete(`/expenses/${created.id}/receipt`)
        .set('Cookie', pmCookie)
        .set(CSRF)
        .expect(200);
      expectOne(created.id, projectId, 'RECEIPT_REMOVED');

      const [current] = await queue(`?projectId=${projectId}`);
      await approveCall(created.id, adminCookie, current.updatedAt).expect(200);
      expectOne(created.id, projectId, 'APPROVED');

      const second = await createExpense(projectId);
      forget();
      await rejectCall(second.id, adminCookie, {
        expectedUpdatedAt: second.updatedAt,
        reason: 'No.',
      }).expect(200);
      expectOne(second.id, projectId, 'REJECTED');

      const third = await createExpense(projectId);
      forget();
      await deleteExpense(third.id, pmCookie).expect(200);
      expectOne(third.id, projectId, 'DELETED');
    });

    it('emits the same events for a general expense, with projectId null', async () => {
      const created = await createGeneral(adminCookie);
      expectOne(created.id, null, 'CREATED');

      await patchExpense(created.id, adminCookie, { amount: 81 }).expect(200);
      expectOne(created.id, null, 'UPDATED');

      await uploadReceipt(created.id, adminCookie)
        .attach('file', PDF, {
          filename: 'us08approvals-general.pdf',
          contentType: 'application/pdf',
        })
        .expect(200);
      expectOne(created.id, null, 'RECEIPT_ADDED');

      await request(app.getHttpServer())
        .delete(`/expenses/${created.id}/receipt`)
        .set('Cookie', adminCookie)
        .set(CSRF)
        .expect(200);
      expectOne(created.id, null, 'RECEIPT_REMOVED');

      const [current] = (await queue('')).filter(
        (item) => item.id === created.id,
      );
      await approveCall(created.id, adminCookie, current.updatedAt).expect(200);
      expectOne(created.id, null, 'APPROVED');

      const second = await createGeneral(adminCookie);
      forget();
      await rejectCall(second.id, adminCookie, {
        expectedUpdatedAt: second.updatedAt,
        reason: 'No.',
      }).expect(200);
      expectOne(second.id, null, 'REJECTED');

      const third = await createGeneral(adminCookie);
      forget();
      await deleteExpense(third.id, adminCookie).expect(200);
      expectOne(third.id, null, 'DELETED');
    });

    it('emits nothing for a 409, a 404 or a failed upload', async () => {
      const projectId = await createProject('events silent');
      const locked = await createExpense(projectId);
      await approveOk(locked);
      const pending = await createExpense(projectId);
      const gone = await createExpense(projectId);
      await deleteExpense(gone.id, pmCookie).expect(200);
      forget();

      // 409 EXPENSE_LOCKED on every PM route.
      expect(
        (await patchExpense(locked.id, pmCookie, { amount: 1 })).status,
      ).toBe(409);
      expect((await deleteExpense(locked.id, pmCookie)).status).toBe(409);
      expect(
        (
          await uploadReceipt(locked.id).attach('file', PDF, {
            filename: 'us08approvals-locked.pdf',
            contentType: 'application/pdf',
          })
        ).status,
      ).toBe(409);
      expect(
        (
          await request(app.getHttpServer())
            .delete(`/expenses/${locked.id}/receipt`)
            .set('Cookie', pmCookie)
            .set(CSRF)
        ).status,
      ).toBe(409);

      // 404 on a deleted expense.
      expect(
        (await patchExpense(gone.id, pmCookie, { amount: 1 })).status,
      ).toBe(404);
      expect((await deleteExpense(gone.id, pmCookie)).status).toBe(404);
      expect(
        (await approveCall(gone.id, adminCookie, gone.updatedAt)).status,
      ).toBe(404);

      // 409 on a decision that does not apply.
      expect(
        (await approveCall(locked.id, adminCookie, locked.updatedAt)).status,
      ).toBe(409);
      expect(
        (await approveCall(pending.id, adminCookie, locked.updatedAt)).status,
      ).toBe(409);

      // A failed upload rolls back: no event, no stored file.
      const files = await prisma.attachment.count();
      const invalid = await uploadReceipt(pending.id).attach(
        'file',
        Buffer.from('just some text'),
        { filename: 'us08approvals-note.txt', contentType: 'text/plain' },
      );
      expect(invalid.status).toBe(400);
      expect(invalid.body.code).toBe('INVALID_FILE_TYPE');
      expect(await prisma.attachment.count()).toBe(files);

      expect(changes()).toEqual([]);
    });
  });
});
