import type { ExpenseStatus } from '../../src/generated/prisma/client.js';
import type { PrismaService } from '../../src/prisma/prisma.service.js';
import { deleteTestExpenses } from '../support/expense-cleanup.js';
import {
  createTestPrismaService,
  resetTestDatabase,
} from './support/test-database.js';

describe('US08 expense schema invariants (real PostgreSQL)', () => {
  let prisma: PrismaService;
  let userId: string;
  let projectId: string;

  function insertExpense(
    status: ExpenseStatus,
    overrides: { amount?: string; projectId?: string | null } = {},
  ) {
    return prisma.expense.create({
      data: {
        projectId:
          overrides.projectId === undefined ? projectId : overrides.projectId,
        description: 'Cement',
        amount: overrides.amount ?? '100.00',
        expenseDate: new Date('2026-12-10T00:00:00.000Z'),
        category: 'MATERIALS',
        status,
        submittedBy: userId,
        submittedByName: 'Db Spec PM',
      },
    });
  }

  beforeAll(() => {
    prisma = createTestPrismaService();
  });

  beforeEach(async () => {
    await resetTestDatabase(prisma);
    const user = await prisma.user.create({
      data: {
        email: 'expenses-db-spec@rafconsult.test',
        fullName: 'Db Spec PM',
        role: 'PROJECT_MANAGER',
      },
    });
    userId = user.id;
    const project = await prisma.project.create({
      data: {
        name: 'Expense db spec',
        description: 'Fixture',
        startDate: new Date('2026-12-01T00:00:00.000Z'),
        endDate: new Date('2027-03-01T00:00:00.000Z'),
        budget: '10000.00',
        ownerId: userId,
      },
    });
    projectId = project.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  describe('expenses_lock_approved trigger', () => {
    it('blocks UPDATE of an APPROVED row', async () => {
      const row = await insertExpense('APPROVED');

      await expect(
        prisma.expense.update({
          where: { id: row.id },
          data: { description: 'Changed' },
        }),
      ).rejects.toThrow(/EXPENSE_LOCKED/);

      const after = await prisma.expense.findUniqueOrThrow({
        where: { id: row.id },
      });
      expect(after.description).toBe('Cement');
    });

    it('blocks a soft delete (UPDATE) of an APPROVED row', async () => {
      const row = await insertExpense('APPROVED');

      await expect(
        prisma.expense.updateMany({
          where: { id: row.id },
          data: { deletedAt: new Date() },
        }),
      ).rejects.toThrow(/EXPENSE_LOCKED/);
    });

    it('blocks DELETE of an APPROVED row', async () => {
      const row = await insertExpense('APPROVED');

      await expect(
        prisma.expense.delete({ where: { id: row.id } }),
      ).rejects.toThrow(/EXPENSE_LOCKED/);

      expect(await prisma.expense.count({ where: { id: row.id } })).toBe(1);
    });

    it('reports SQLSTATE P0001 for the raw error', async () => {
      const row = await insertExpense('APPROVED');

      await expect(
        prisma.$executeRaw`UPDATE expenses SET description = 'x' WHERE id = ${row.id}::uuid`,
      ).rejects.toThrow(/P0001/);
    });

    it.each(['PENDING', 'REJECTED'] as const)(
      'allows UPDATE and DELETE of a %s row',
      async (status) => {
        const row = await insertExpense(status);

        const updated = await prisma.expense.update({
          where: { id: row.id },
          data: { description: 'Changed', status: 'PENDING' },
        });
        expect(updated.description).toBe('Changed');

        await prisma.expense.delete({ where: { id: row.id } });
        expect(await prisma.expense.count({ where: { id: row.id } })).toBe(0);
      },
    );

    it('allows approving a PENDING row, then locks it', async () => {
      const row = await insertExpense('PENDING');

      await prisma.expense.update({
        where: { id: row.id },
        data: { status: 'APPROVED' },
      });

      await expect(
        prisma.expense.update({
          where: { id: row.id },
          data: { status: 'REJECTED' },
        }),
      ).rejects.toThrow(/EXPENSE_LOCKED/);
    });

    it('is bypassed only by deleteTestExpenses, which re-enables it', async () => {
      const approved = await insertExpense('APPROVED');
      const pending = await insertExpense('PENDING');

      await deleteTestExpenses(prisma, { projectId });

      expect(
        await prisma.expense.count({
          where: { id: { in: [approved.id, pending.id] } },
        }),
      ).toBe(0);

      const again = await insertExpense('APPROVED');
      await expect(
        prisma.expense.delete({ where: { id: again.id } }),
      ).rejects.toThrow(/EXPENSE_LOCKED/);
    });
  });

  describe('expenses_amount_positive check', () => {
    it('rejects amount = 0', async () => {
      await expect(
        insertExpense('PENDING', { amount: '0.00' }),
      ).rejects.toThrow(/expenses_amount_positive/);
    });

    it('rejects a negative amount', async () => {
      await expect(
        insertExpense('PENDING', { amount: '-1.00' }),
      ).rejects.toThrow(/expenses_amount_positive/);
    });

    it('rejects an update to amount = 0', async () => {
      const row = await insertExpense('PENDING');
      await expect(
        prisma.expense.update({ where: { id: row.id }, data: { amount: '0' } }),
      ).rejects.toThrow(/expenses_amount_positive/);
    });

    it('accepts the smallest amount and stores 2 decimal places', async () => {
      const row = await insertExpense('PENDING', { amount: '0.01' });
      expect(row.amount.toFixed(2)).toBe('0.01');
    });
  });

  it('allows a general expense (project_id null)', async () => {
    const row = await insertExpense('PENDING', { projectId: null });
    expect(row.projectId).toBeNull();
  });

  it('restricts deleting a project that has expenses', async () => {
    await insertExpense('PENDING');
    await expect(
      prisma.project.delete({ where: { id: projectId } }),
    ).rejects.toThrow();
  });
});
