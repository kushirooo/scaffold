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
import type { Prisma } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { deleteTestExpenses } from './support/expense-cleanup.js';

const PASSWORD = process.env.SEED_PASSWORD;
const CSRF = { [CSRF_HEADER]: '1' };
const PREFIX = 'US08 test ';
const OTHER_PM_PREFIX = 'us08-pm-';
const TIME_ZONE = process.env.APP_TIMEZONE ?? 'Asia/Kuala_Lumpur';
const TODAY = todayInTimeZone(TIME_ZONE);
const TOMORROW = addDays(TODAY, 1);

if (!PASSWORD) {
  throw new Error('SEED_PASSWORD is not set for the e2e suite.');
}

const NOT_FOUND = 'The item was not found.';
const FORBIDDEN = 'You do not have permission to do this.';
const AMOUNT_MESSAGE =
  'Enter an amount greater than 0 with no more than 2 decimal places.';
const DATE_MESSAGE = 'Enter a valid expense date.';
const CATEGORY_MESSAGE = 'Select a valid expense category.';
const DESCRIPTION_MESSAGE = 'Enter a description of up to 300 characters.';
const LOCKED_MESSAGE = 'An approved expense cannot be changed.';

const TEST_EXPENSES: Prisma.ExpenseWhereInput = {
  OR: [
    { project: { name: { startsWith: PREFIX } } },
    { description: { startsWith: PREFIX } },
  ],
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

describe('US08 expenses (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let pmCookie: string;
  let pmId: string;
  let adminCookie: string;
  let adminId: string;
  let workerCookie: string;
  let viewerCookie: string;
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

  async function createProject(name: string, status?: string): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/projects')
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({
        name: `${PREFIX}${name}`,
        description: 'US08 expense API coverage.',
        startDate: TODAY,
        endDate: addDays(TODAY, 90),
        budget: 10000,
        ...(status ? { status } : {}),
      })
      .expect(201);
    return response.body.id as string;
  }

  function body(overrides: Record<string, unknown> = {}) {
    return {
      description: `${PREFIX}Cement, 200 bags`,
      amount: 4250,
      expenseDate: TODAY,
      category: 'MATERIALS',
      ...overrides,
    };
  }

  function post(
    path: string,
    cookie: string,
    payload: Record<string, unknown> = body(),
  ) {
    return request(app.getHttpServer())
      .post(path)
      .set('Cookie', cookie)
      .set(CSRF)
      .send(payload);
  }

  function get(path: string, cookie: string) {
    return request(app.getHttpServer()).get(path).set('Cookie', cookie);
  }

  function patch(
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

  function del(expenseId: string, cookie: string) {
    return request(app.getHttpServer())
      .delete(`/expenses/${expenseId}`)
      .set('Cookie', cookie)
      .set(CSRF);
  }

  async function createExpense(
    projectId: string,
    overrides: Record<string, unknown> = {},
  ): Promise<string> {
    const response = await post(
      `/projects/${projectId}/expenses`,
      pmCookie,
      body(overrides),
    ).expect(201);
    return response.body.data.id as string;
  }

  async function createGeneral(
    overrides: Record<string, unknown> = {},
  ): Promise<string> {
    const response = await post(
      '/expenses/general',
      adminCookie,
      body(overrides),
    ).expect(201);
    return response.body.data.id as string;
  }

  async function reject(expenseId: string): Promise<void> {
    await prisma.expense.update({
      where: { id: expenseId },
      data: {
        status: 'REJECTED',
        decidedBy: adminId,
        decidedByName: 'Admin',
        decidedAt: new Date(),
        rejectionReason: 'The receipt is missing.',
      },
    });
  }

  async function approve(expenseId: string): Promise<void> {
    await prisma.expense.update({
      where: { id: expenseId },
      data: {
        status: 'APPROVED',
        decidedBy: adminId,
        decidedByName: 'Admin',
        decidedAt: new Date(),
      },
    });
  }

  async function cleanup(): Promise<void> {
    await deleteTestExpenses(prisma, TEST_EXPENSES);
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
        fullName: 'US08 Other PM',
        role: 'PROJECT_MANAGER',
        isActive: true,
        credential: { create: { passwordHash: pmCredential.passwordHash } },
      },
    });
    ({ cookie: otherPmCookie } = await login(email));

    await cleanup();
  });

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
  });

  it('AC1: stores a project budget and returns it', async () => {
    const created = await request(app.getHttpServer())
      .post('/projects')
      .set('Cookie', pmCookie)
      .set(CSRF)
      .send({
        name: `${PREFIX}budget`,
        description: 'Budget regression.',
        startDate: TODAY,
        endDate: addDays(TODAY, 30),
        budget: 125000.5,
      })
      .expect(201);
    expect(created.body.budget).toBe(125000.5);

    const fetched = await get(`/projects/${created.body.id}`, pmCookie).expect(
      200,
    );
    expect(fetched.body.budget).toBe(125000.5);
  });

  describe('create', () => {
    it('records a project expense (201) with the contract shape', async () => {
      const projectId = await createProject('create');
      const response = await post(
        `/projects/${projectId}/expenses`,
        pmCookie,
        body({
          description: `  ${PREFIX}Cement  `,
          amount: 4250.1,
          expenseDate: ` ${TODAY} `,
        }),
      ).expect(201);

      expect(response.body.message).toBe(
        'Expense recorded and sent for approval.',
      );
      expect(response.body.data).toEqual({
        id: expect.any(String),
        projectId,
        projectName: `${PREFIX}create`,
        description: `${PREFIX}Cement`,
        amount: 4250.1,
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
        createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T.*Z$/),
        updatedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T.*Z$/),
      });
      expect(response.body.data.submittedByName.length).toBeGreaterThan(0);
    });

    it('records a general expense (201) with a null project', async () => {
      const response = await post(
        '/expenses/general',
        adminCookie,
        body({ category: 'PERMITS_FEES' }),
      ).expect(201);

      expect(response.body.message).toBe(
        'Expense recorded and sent for approval.',
      );
      expect(response.body.data).toMatchObject({
        projectId: null,
        projectName: null,
        category: 'PERMITS_FEES',
        status: 'PENDING',
        submittedBy: adminId,
      });
    });

    it('allows a date before the project start and a not-ACTIVE project', async () => {
      const projectId = await createProject('on-hold', 'On Hold');
      await post(
        `/projects/${projectId}/expenses`,
        pmCookie,
        body({ expenseDate: addDays(TODAY, -30) }),
      ).expect(201);
    });

    it.each([
      ['zero', 0],
      ['three decimals', 0.001],
      ['negative', -5],
      ['a string', '12'],
      ['missing', undefined],
      ['1e-7', 1e-7],
      ['5e-8', 5e-8],
      ['1e12', 1e12],
    ])('rejects an amount that is %s', async (_name, amount) => {
      const projectId = await createProject('amount');
      const response = await post(
        `/projects/${projectId}/expenses`,
        pmCookie,
        body({ amount }),
      );
      expectError(response, 400, 'INVALID_AMOUNT', AMOUNT_MESSAGE);
    });

    it.each([
      ['malformed', '10/12/2026'],
      ['not a calendar day', '2026-02-30'],
      ['missing', undefined],
      ['year 0', '0000-01-01'],
      ['before 1900', '1899-12-31'],
    ])('rejects a date that is %s', async (_name, expenseDate) => {
      const projectId = await createProject('date');
      const response = await post(
        `/projects/${projectId}/expenses`,
        pmCookie,
        body({ expenseDate }),
      );
      expectError(response, 400, 'INVALID_EXPENSE_DATE', DATE_MESSAGE);
    });

    it('accepts the smallest and largest amounts and the earliest date', async () => {
      const projectId = await createProject('limits');
      const smallest = await post(
        `/projects/${projectId}/expenses`,
        pmCookie,
        body({ amount: 0.01 }),
      );
      expect(smallest.status).toBe(201);
      expect(smallest.body.data.amount).toBe(0.01);

      const largest = await post(
        `/projects/${projectId}/expenses`,
        pmCookie,
        body({ amount: 999999999999.99 }),
      );
      expect(largest.status).toBe(201);
      expect(largest.body.data.amount).toBe(999999999999.99);

      const earliest = await post(
        `/projects/${projectId}/expenses`,
        pmCookie,
        body({ expenseDate: '1900-01-01' }),
      );
      expect(earliest.status).toBe(201);
      expect(earliest.body.data.expenseDate).toBe('1900-01-01');
    });

    it('rejects tomorrow in APP_TIMEZONE', async () => {
      const projectId = await createProject('future');
      const response = await post(
        `/projects/${projectId}/expenses`,
        pmCookie,
        body({ expenseDate: TOMORROW }),
      );
      expectError(
        response,
        400,
        'EXPENSE_DATE_IN_FUTURE',
        'The expense date cannot be in the future.',
      );
    });

    it.each([
      ['unknown', 'FOOD'],
      ['lower case', 'materials'],
      ['missing', undefined],
    ])('rejects a category that is %s', async (_name, category) => {
      const projectId = await createProject('category');
      const response = await post(
        `/projects/${projectId}/expenses`,
        pmCookie,
        body({ category }),
      );
      expectError(response, 400, 'INVALID_EXPENSE_CATEGORY', CATEGORY_MESSAGE);
    });

    it.each([
      ['empty', ''],
      ['blank', '   '],
      ['301 characters', 'a'.repeat(301)],
    ])('rejects a description that is %s', async (_name, description) => {
      const projectId = await createProject('description');
      const response = await post(
        `/projects/${projectId}/expenses`,
        pmCookie,
        body({ description }),
      );
      expectError(response, 400, 'VALIDATION_FAILED', DESCRIPTION_MESSAGE);
    });

    it('accepts a 300 character description', async () => {
      const projectId = await createProject('long');
      await post(
        `/projects/${projectId}/expenses`,
        pmCookie,
        body({ description: 'a'.repeat(300) }),
      ).expect(201);
      await deleteTestExpenses(prisma, { projectId });
    });

    it('rejects an unknown field', async () => {
      const projectId = await createProject('unknown');
      const response = await post(
        `/projects/${projectId}/expenses`,
        pmCookie,
        body({ status: 'APPROVED' }),
      );
      expect(response.status).toBe(400);
      expect(response.body.code).toBe('VALIDATION_FAILED');
    });

    it('rejects a bad project id with INVALID_ID', async () => {
      const response = await post('/projects/not-a-uuid/expenses', pmCookie);
      expectError(response, 400, 'INVALID_ID', 'The identifier is not valid.');
    });

    it('requires a signed-in user', async () => {
      const projectId = await createProject('anonymous');
      const response = await request(app.getHttpServer())
        .get(`/projects/${projectId}/expenses`)
        .expect(401);
      expect(response.body.code).toBe('UNAUTHENTICATED');
    });
  });

  describe('role matrix', () => {
    let projectId: string;
    let projectExpenseId: string;
    let generalExpenseId: string;

    beforeAll(async () => {
      projectId = await createProject('roles');
      projectExpenseId = await createExpense(projectId);
      generalExpenseId = await createGeneral();
    });

    it('project routes: the owning PM is allowed', async () => {
      await get(`/projects/${projectId}/expenses`, pmCookie).expect(200);
    });

    it('project routes: another PM gets 404', async () => {
      expectError(
        await get(`/projects/${projectId}/expenses`, otherPmCookie),
        404,
        'NOT_FOUND',
        NOT_FOUND,
      );
      expectError(
        await post(`/projects/${projectId}/expenses`, otherPmCookie),
        404,
        'NOT_FOUND',
        NOT_FOUND,
      );
    });

    it.each([
      ['Admin', () => adminCookie],
      ['Worker', () => workerCookie],
      ['Viewer', () => viewerCookie],
    ])('project routes: %s gets 403', async (_role, cookie) => {
      expectError(
        await get(`/projects/${projectId}/expenses`, cookie()),
        403,
        'FORBIDDEN_ROLE',
        FORBIDDEN,
      );
      expectError(
        await post(`/projects/${projectId}/expenses`, cookie()),
        403,
        'FORBIDDEN_ROLE',
        FORBIDDEN,
      );
    });

    it('a missing project gives 404 for the PM', async () => {
      expectError(
        await get(
          '/projects/00000000-0000-4000-8000-000000000000/expenses',
          pmCookie,
        ),
        404,
        'NOT_FOUND',
        NOT_FOUND,
      );
    });

    it('an archived project gives 404 for list, create, edit and delete', async () => {
      const archivedId = await createProject('archived');
      const expenseId = await createExpense(archivedId);
      await request(app.getHttpServer())
        .delete(`/projects/${archivedId}`)
        .set('Cookie', pmCookie)
        .set(CSRF)
        .expect(200);

      for (const response of [
        await get(`/projects/${archivedId}/expenses`, pmCookie),
        await post(`/projects/${archivedId}/expenses`, pmCookie),
        await patch(expenseId, pmCookie, { amount: 5 }),
        await del(expenseId, pmCookie),
        await patch(expenseId, adminCookie, { amount: 5 }),
      ]) {
        expectError(response, 404, 'NOT_FOUND', NOT_FOUND);
      }
    });

    it('general routes: Admin is allowed', async () => {
      await get('/expenses/general', adminCookie).expect(200);
    });

    it.each([
      ['PM', () => pmCookie],
      ['Worker', () => workerCookie],
      ['Viewer', () => viewerCookie],
    ])('general routes: %s gets 403', async (_role, cookie) => {
      expectError(
        await get('/expenses/general', cookie()),
        403,
        'FORBIDDEN_ROLE',
        FORBIDDEN,
      );
      expectError(
        await post('/expenses/general', cookie()),
        403,
        'FORBIDDEN_ROLE',
        FORBIDDEN,
      );
    });

    it.each([
      ['Worker', () => workerCookie],
      ['Viewer', () => viewerCookie],
    ])('expense routes: %s gets 403 before any lookup', async (_r, cookie) => {
      for (const id of [
        projectExpenseId,
        '00000000-0000-4000-8000-000000000000',
      ]) {
        expectError(
          await patch(id, cookie(), { amount: 5 }),
          403,
          'FORBIDDEN_ROLE',
          FORBIDDEN,
        );
        expectError(await del(id, cookie()), 403, 'FORBIDDEN_ROLE', FORBIDDEN);
      }
    });

    it('expense routes: another PM gets 404', async () => {
      expectError(
        await patch(projectExpenseId, otherPmCookie, { amount: 5 }),
        404,
        'NOT_FOUND',
        NOT_FOUND,
      );
      expectError(
        await del(projectExpenseId, otherPmCookie),
        404,
        'NOT_FOUND',
        NOT_FOUND,
      );
    });

    it('expense routes: Admin on a project expense gets 403', async () => {
      expectError(
        await patch(projectExpenseId, adminCookie, { amount: 5 }),
        403,
        'FORBIDDEN_ROLE',
        FORBIDDEN,
      );
      expectError(
        await del(projectExpenseId, adminCookie),
        403,
        'FORBIDDEN_ROLE',
        FORBIDDEN,
      );
      const row = await prisma.expense.findUniqueOrThrow({
        where: { id: projectExpenseId },
      });
      expect(row.deletedAt).toBeNull();
      expect(row.amount.toFixed(2)).toBe('4250.00');
    });

    it('expense routes: PM on a general expense gets 404', async () => {
      expectError(
        await patch(generalExpenseId, pmCookie, { amount: 5 }),
        404,
        'NOT_FOUND',
        NOT_FOUND,
      );
      expectError(
        await del(generalExpenseId, pmCookie),
        404,
        'NOT_FOUND',
        NOT_FOUND,
      );
    });

    it('expense routes: an unknown id gives 404 and a bad id gives 400', async () => {
      expectError(
        await patch('00000000-0000-4000-8000-000000000000', pmCookie, {
          amount: 5,
        }),
        404,
        'NOT_FOUND',
        NOT_FOUND,
      );
      expectError(
        await patch('not-a-uuid', pmCookie, { amount: 5 }),
        400,
        'INVALID_ID',
        'The identifier is not valid.',
      );
    });

    it('expense routes: Admin edits and deletes a general expense', async () => {
      await patch(generalExpenseId, adminCookie, { amount: 99 }).expect(200);
      const response = await del(generalExpenseId, adminCookie).expect(200);
      expect(response.body.data).toEqual({ id: generalExpenseId });
    });
  });

  describe('list', () => {
    it('orders by date, createdAt, then id, and reverses for asc', async () => {
      const projectId = await createProject('list-order');
      const older = await createExpense(projectId, {
        expenseDate: addDays(TODAY, -5),
      });
      const tieA = await createExpense(projectId, { amount: 1 });
      const tieB = await createExpense(projectId, { amount: 2 });
      const tieC = await createExpense(projectId, { amount: 3 });

      // Same date and same createdAt for tieA and tieB: the id decides.
      const sameInstant = new Date('2026-01-01T00:00:00.000Z');
      await prisma.expense.updateMany({
        where: { id: { in: [tieA, tieB] } },
        data: { createdAt: sameInstant },
      });
      await prisma.expense.update({
        where: { id: tieC },
        data: { createdAt: new Date('2026-01-02T00:00:00.000Z') },
      });
      const [firstId, secondId] = [tieA, tieB].sort().reverse();

      const desc = await get(
        `/projects/${projectId}/expenses`,
        pmCookie,
      ).expect(200);
      const descIds = desc.body.data.map((item: { id: string }) => item.id);
      expect(descIds).toEqual([tieC, firstId, secondId, older]);

      const explicitDesc = await get(
        `/projects/${projectId}/expenses?order=desc`,
        pmCookie,
      ).expect(200);
      expect(
        explicitDesc.body.data.map((item: { id: string }) => item.id),
      ).toEqual(descIds);

      const asc = await get(
        `/projects/${projectId}/expenses?order=asc`,
        pmCookie,
      ).expect(200);
      expect(asc.body.data.map((item: { id: string }) => item.id)).toEqual([
        older,
        secondId,
        firstId,
        tieC,
      ]);
    });

    it('filters by status and category and rejects bad values', async () => {
      const projectId = await createProject('list-filter');
      const pending = await createExpense(projectId, { category: 'LABOUR' });
      const rejected = await createExpense(projectId, { category: 'OTHER' });
      const approved = await createExpense(projectId, { category: 'LABOUR' });
      await reject(rejected);
      await approve(approved);

      const ids = async (query: string): Promise<string[]> => {
        const response = await get(
          `/projects/${projectId}/expenses${query}`,
          pmCookie,
        ).expect(200);
        return response.body.data.map((item: { id: string }) => item.id).sort();
      };

      expect(await ids('?status=PENDING')).toEqual([pending]);
      expect(await ids('?status=REJECTED')).toEqual([rejected]);
      expect(await ids('?status=APPROVED')).toEqual([approved]);
      expect(await ids('?category=LABOUR')).toEqual([pending, approved].sort());
      expect(await ids('?category=LABOUR&status=APPROVED')).toEqual([approved]);
      expect(await ids('?category=EQUIPMENT')).toEqual([]);

      expectError(
        await get(`/projects/${projectId}/expenses?status=DONE`, pmCookie),
        400,
        'INVALID_STATUS',
        'Select a valid status.',
      );
      expectError(
        await get(`/projects/${projectId}/expenses?category=X`, pmCookie),
        400,
        'INVALID_EXPENSE_CATEGORY',
        CATEGORY_MESSAGE,
      );
      const order = await get(
        `/projects/${projectId}/expenses?order=up`,
        pmCookie,
      );
      expectError(
        order,
        400,
        'VALIDATION_FAILED',
        'Select a valid sort order.',
      );
    });

    it('returns the approved expense as locked', async () => {
      const projectId = await createProject('list-locked');
      const id = await createExpense(projectId);
      await approve(id);
      const response = await get(
        `/projects/${projectId}/expenses`,
        pmCookie,
      ).expect(200);
      expect(response.body.data[0]).toMatchObject({
        id,
        status: 'APPROVED',
        isLocked: true,
        decidedByName: 'Admin',
      });
    });

    it('does not list deleted expenses or other projects', async () => {
      const projectId = await createProject('list-deleted');
      const otherProjectId = await createProject('list-other');
      const kept = await createExpense(projectId);
      const removed = await createExpense(projectId);
      await createExpense(otherProjectId);
      await del(removed, pmCookie).expect(200);

      const response = await get(
        `/projects/${projectId}/expenses`,
        pmCookie,
      ).expect(200);
      expect(response.body.data.map((item: { id: string }) => item.id)).toEqual(
        [kept],
      );
    });

    it('lists general expenses only for the general route', async () => {
      const projectId = await createProject('list-general');
      const projectExpense = await createExpense(projectId);
      const general = await createGeneral({ category: 'TRANSPORT' });
      const removed = await createGeneral();
      await del(removed, adminCookie).expect(200);

      const response = await get(
        '/expenses/general?category=TRANSPORT',
        adminCookie,
      ).expect(200);
      const ids = response.body.data.map((item: { id: string }) => item.id);
      expect(ids).toContain(general);
      expect(ids).not.toContain(projectExpense);
      expect(ids).not.toContain(removed);
      for (const item of response.body.data) {
        expect(item.projectId).toBeNull();
        expect(item.projectName).toBeNull();
      }

      const all = await get('/expenses/general', adminCookie).expect(200);
      const allIds = all.body.data.map((item: { id: string }) => item.id);
      expect(allIds).not.toContain(projectExpense);
      expect(allIds).not.toContain(removed);
    });
  });

  describe('edit', () => {
    it('updates only the sent fields', async () => {
      const projectId = await createProject('edit-partial');
      const id = await createExpense(projectId);
      const before = (
        await get(`/projects/${projectId}/expenses`, pmCookie).expect(200)
      ).body.data[0];

      const response = await patch(id, pmCookie, {
        amount: 12.5,
        description: `  ${PREFIX}Sand  `,
      }).expect(200);

      expect(response.body.message).toBe('Expense updated.');
      expect(response.body.data).toMatchObject({
        id,
        description: `${PREFIX}Sand`,
        amount: 12.5,
        expenseDate: before.expenseDate,
        category: 'MATERIALS',
        status: 'PENDING',
        isLocked: false,
        createdAt: before.createdAt,
      });
      expect(response.body.data.updatedAt).not.toBe(before.updatedAt);

      const category = await patch(id, pmCookie, {
        category: 'TRANSPORT',
        expenseDate: addDays(TODAY, -2),
      }).expect(200);
      expect(category.body.data).toMatchObject({
        category: 'TRANSPORT',
        expenseDate: addDays(TODAY, -2),
        amount: 12.5,
      });
    });

    it('rejects an empty body', async () => {
      const projectId = await createProject('edit-empty');
      const id = await createExpense(projectId);
      expectError(
        await patch(id, pmCookie, {}),
        400,
        'VALIDATION_FAILED',
        'Provide at least one field to update.',
      );
    });

    it('applies the create rules to each field', async () => {
      const projectId = await createProject('edit-rules');
      const id = await createExpense(projectId);
      expectError(
        await patch(id, pmCookie, { amount: 0 }),
        400,
        'INVALID_AMOUNT',
        AMOUNT_MESSAGE,
      );
      for (const amount of [1e-7, 5e-8, 1e12, -5]) {
        expectError(
          await patch(id, pmCookie, { amount }),
          400,
          'INVALID_AMOUNT',
          AMOUNT_MESSAGE,
        );
      }
      expectError(
        await patch(id, pmCookie, { expenseDate: '0000-01-01' }),
        400,
        'INVALID_EXPENSE_DATE',
        DATE_MESSAGE,
      );
      expect((await patch(id, pmCookie, { amount: 0.01 })).status).toBe(200);
      expect(
        (await patch(id, pmCookie, { amount: 999999999999.99 })).status,
      ).toBe(200);
      expectError(
        await patch(id, pmCookie, { expenseDate: '2026-02-30' }),
        400,
        'INVALID_EXPENSE_DATE',
        DATE_MESSAGE,
      );
      expectError(
        await patch(id, pmCookie, { expenseDate: TOMORROW }),
        400,
        'EXPENSE_DATE_IN_FUTURE',
        'The expense date cannot be in the future.',
      );
      expectError(
        await patch(id, pmCookie, { category: 'X' }),
        400,
        'INVALID_EXPENSE_CATEGORY',
        CATEGORY_MESSAGE,
      );
      expectError(
        await patch(id, pmCookie, { description: '' }),
        400,
        'VALIDATION_FAILED',
        DESCRIPTION_MESSAGE,
      );
      expectError(
        await patch(id, pmCookie, { amount: null }),
        400,
        'INVALID_AMOUNT',
        AMOUNT_MESSAGE,
      );
    });

    it('sends a rejected expense back for approval', async () => {
      const projectId = await createProject('edit-rejected');
      const id = await createExpense(projectId);
      await reject(id);

      const response = await patch(id, pmCookie, { amount: 20 }).expect(200);

      expect(response.body.message).toBe(
        'Expense updated and sent for approval again.',
      );
      expect(response.body.data).toMatchObject({
        id,
        amount: 20,
        status: 'PENDING',
        isLocked: false,
        decidedBy: null,
        decidedByName: null,
        decidedAt: null,
        rejectionReason: null,
      });
      const row = await prisma.expense.findUniqueOrThrow({ where: { id } });
      expect(row.status).toBe('PENDING');
      expect(row.decidedBy).toBeNull();
      expect(row.rejectionReason).toBeNull();
    });

    it('gives 409 EXPENSE_LOCKED for an approved expense', async () => {
      const projectId = await createProject('edit-approved');
      const id = await createExpense(projectId);
      await approve(id);

      expectError(
        await patch(id, pmCookie, { amount: 20 }),
        409,
        'EXPENSE_LOCKED',
        LOCKED_MESSAGE,
      );
      expectError(
        await del(id, pmCookie),
        409,
        'EXPENSE_LOCKED',
        LOCKED_MESSAGE,
      );

      const row = await prisma.expense.findUniqueOrThrow({ where: { id } });
      expect(row.status).toBe('APPROVED');
      expect(row.amount.toFixed(2)).toBe('4250.00');
      expect(row.deletedAt).toBeNull();
    });

    it('gives 409 EXPENSE_LOCKED for an approved general expense', async () => {
      const id = await createGeneral();
      await approve(id);
      expectError(
        await patch(id, adminCookie, { amount: 20 }),
        409,
        'EXPENSE_LOCKED',
        LOCKED_MESSAGE,
      );
      expectError(
        await del(id, adminCookie),
        409,
        'EXPENSE_LOCKED',
        LOCKED_MESSAGE,
      );
    });

    it('gives 404 for a deleted expense', async () => {
      const projectId = await createProject('edit-deleted');
      const id = await createExpense(projectId);
      await del(id, pmCookie).expect(200);
      expectError(
        await patch(id, pmCookie, { amount: 20 }),
        404,
        'NOT_FOUND',
        NOT_FOUND,
      );
    });
  });

  describe('delete', () => {
    it('soft-deletes, then gives 404 and drops it from the list', async () => {
      const projectId = await createProject('delete');
      const id = await createExpense(projectId);

      const response = await del(id, pmCookie).expect(200);
      expect(response.body).toEqual({
        message: 'Expense deleted.',
        data: { id },
      });

      const row = await prisma.expense.findUniqueOrThrow({ where: { id } });
      expect(row.deletedAt).not.toBeNull();

      expectError(await del(id, pmCookie), 404, 'NOT_FOUND', NOT_FOUND);
      const list = await get(
        `/projects/${projectId}/expenses`,
        pmCookie,
      ).expect(200);
      expect(list.body.data).toEqual([]);
    });

    it('deletes a rejected expense', async () => {
      const projectId = await createProject('delete-rejected');
      const id = await createExpense(projectId);
      await reject(id);
      await del(id, pmCookie).expect(200);
    });
  });
});
