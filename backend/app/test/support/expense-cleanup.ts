import type { Prisma } from '../../src/generated/prisma/client.js';
import type { PrismaService } from '../../src/prisma/prisma.service.js';

/**
 * Test code only. An APPROVED expense cannot be deleted while the
 * `expenses_lock_approved` trigger is on, so it would block deleting its
 * project. This turns the trigger off, deletes the matching expenses, and
 * turns it back on, all in ONE transaction: the trigger is never left off, and
 * other connections never see it off (DDL is transactional in PostgreSQL).
 *
 * Every e2e suite that records expenses calls this before it deletes its
 * projects.
 */
export async function deleteTestExpenses(
  prisma: PrismaService,
  where: Prisma.ExpenseWhereInput,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(
      'ALTER TABLE expenses DISABLE TRIGGER expenses_lock_approved',
    );
    await tx.expense.deleteMany({ where });
    await tx.$executeRawUnsafe(
      'ALTER TABLE expenses ENABLE TRIGGER expenses_lock_approved',
    );
  });
}
