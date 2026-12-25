import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { apiError } from '../common/api-error.js';
import {
  budgetFigures,
  toMoney,
  type BudgetFigures,
} from '../budget/budget.rules.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ApprovalsQueryDto } from './dto/approvals-query.dto.js';
import { buildDecisionNotification } from './expense-notifications.js';
import {
  EXPENSE_SELECT,
  toExpenseResponse,
  type ExpenseRow,
} from './expense.mapper.js';
import {
  EXPENSE_MESSAGES,
  MAX_DECIDED_QUEUE_ROWS,
  type ExpenseApprovalItem,
  type ExpenseStatusValue,
} from './expense.types.js';
import { ExpensesService, type ExpenseMutation } from './expenses.service.js';

/** Approval rows also need the project's budget (contract 16.2). */
const APPROVAL_SELECT = {
  ...EXPENSE_SELECT,
  project: {
    select: {
      id: true,
      name: true,
      ownerId: true,
      isArchived: true,
      budget: true,
    },
  },
} satisfies Prisma.ExpenseSelect;

type Decision = 'APPROVED' | 'REJECTED';

function notFound(): never {
  throw apiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'The item was not found.');
}

/** Contract 10.8 to 10.10. Admin only. */
@Injectable()
export class ExpenseApprovalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly expenses: ExpensesService,
  ) {}

  /** Contract 10.8. */
  async queue(
    user: AuthenticatedUser,
    query: ApprovalsQueryDto,
  ): Promise<ExpenseApprovalItem[]> {
    this.expenses.requireAdmin(user);

    const status: ExpenseStatusValue = query.status ?? 'PENDING';
    const rows = await this.prisma.expense.findMany({
      where: {
        deletedAt: null,
        status,
        ...(query.projectId ? { projectId: query.projectId } : {}),
        OR: [{ projectId: null }, { project: { isArchived: false } }],
      },
      orderBy:
        status === 'PENDING'
          ? [{ createdAt: 'asc' }, { id: 'asc' }]
          : [{ decidedAt: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }],
      ...(status === 'PENDING' ? {} : { take: MAX_DECIDED_QUEUE_ROWS }),
      select: APPROVAL_SELECT,
    });

    const figures = await this.figuresByProject(rows);
    return rows.map((row) => {
      const project = row.project;
      const projectFigures = row.projectId
        ? figures.get(row.projectId)
        : undefined;
      return {
        ...toExpenseResponse(row),
        project:
          project && projectFigures
            ? {
                id: project.id,
                name: project.name,
                budget: toMoney(project.budget),
                spent: toMoney(projectFigures.spent),
                remaining: toMoney(projectFigures.remaining),
                alertLevel: projectFigures.alertLevel,
              }
            : null,
      };
    });
  }

  /** Contract 10.9. */
  approve(
    user: AuthenticatedUser,
    expenseId: string,
    expectedUpdatedAt: string,
  ): Promise<ExpenseMutation> {
    return this.decide(user, expenseId, 'APPROVED', expectedUpdatedAt, null);
  }

  /** Contract 10.10. */
  reject(
    user: AuthenticatedUser,
    expenseId: string,
    expectedUpdatedAt: string,
    reason: string,
  ): Promise<ExpenseMutation> {
    return this.decide(user, expenseId, 'REJECTED', expectedUpdatedAt, reason);
  }

  /** Spent, remaining and alert level for each project in `rows` (4.2). */
  private async figuresByProject(
    rows: Array<{
      projectId: string | null;
      project: { budget: Prisma.Decimal } | null;
    }>,
  ): Promise<Map<string, BudgetFigures>> {
    const budgets = new Map<string, Prisma.Decimal>();
    for (const row of rows) {
      if (row.projectId && row.project) {
        budgets.set(row.projectId, row.project.budget);
      }
    }
    const result = new Map<string, BudgetFigures>();
    if (budgets.size === 0) {
      return result;
    }

    const sums = await this.prisma.expense.groupBy({
      by: ['projectId', 'status'],
      where: {
        projectId: { in: [...budgets.keys()] },
        deletedAt: null,
        status: { in: ['APPROVED', 'PENDING'] },
      },
      _sum: { amount: true },
    });

    const zero = new Prisma.Decimal(0);
    for (const [projectId, budget] of budgets) {
      const sumFor = (status: 'APPROVED' | 'PENDING'): Prisma.Decimal =>
        sums.find((sum) => sum.projectId === projectId && sum.status === status)
          ?._sum.amount ?? zero;
      result.set(
        projectId,
        budgetFigures({
          budget,
          approved: sumFor('APPROVED'),
          pending: sumFor('PENDING'),
        }),
      );
    }
    return result;
  }

  private async decide(
    user: AuthenticatedUser,
    expenseId: string,
    decision: Decision,
    expectedUpdatedAt: string,
    reason: string | null,
  ): Promise<ExpenseMutation> {
    this.expenses.requireAdmin(user);

    const row = await this.prisma.$transaction(async (tx) => {
      // One conditional update: the expense is still pending, nobody edited
      // it since the Admin opened it, and its project is not archived.
      const result = await tx.expense.updateMany({
        where: {
          id: expenseId,
          status: 'PENDING',
          deletedAt: null,
          updatedAt: new Date(expectedUpdatedAt),
          OR: [{ projectId: null }, { project: { isArchived: false } }],
        },
        data: {
          status: decision,
          decidedBy: user.id,
          decidedByName: user.fullName,
          decidedAt: new Date(),
          rejectionReason: reason,
        },
      });

      if (result.count === 0) {
        await this.explainNoMatch(tx, expenseId);
      }

      const decided = await tx.expense.findUniqueOrThrow({
        where: { id: expenseId },
        select: EXPENSE_SELECT,
      });

      // A general expense sends no notification.
      if (decided.projectId && decided.project) {
        await tx.notification.create({
          data: {
            userId: decided.project.ownerId,
            projectId: decided.projectId,
            ...buildDecisionNotification({
              decision,
              description: decided.description,
              amount: decided.amount,
              reason,
            }),
          },
        });
      }
      return decided;
    });

    await this.expenses.emitChanged(row, decision);
    return {
      message:
        decision === 'APPROVED'
          ? EXPENSE_MESSAGES.approved
          : EXPENSE_MESSAGES.rejected,
      data: toExpenseResponse(row satisfies ExpenseRow),
    };
  }

  /** Say why the conditional update changed nothing (contract 10.9). */
  private async explainNoMatch(
    tx: Prisma.TransactionClient,
    expenseId: string,
  ): Promise<never> {
    const current = await tx.expense.findUnique({
      where: { id: expenseId },
      select: {
        status: true,
        deletedAt: true,
        project: { select: { isArchived: true } },
      },
    });
    if (!current || current.deletedAt || current.project?.isArchived) {
      notFound();
    }
    if (current.status !== 'PENDING') {
      throw apiError(
        HttpStatus.CONFLICT,
        'EXPENSE_NOT_PENDING',
        EXPENSE_MESSAGES.notPending,
      );
    }
    throw apiError(
      HttpStatus.CONFLICT,
      'EXPENSE_CHANGED',
      EXPENSE_MESSAGES.changed,
    );
  }
}
