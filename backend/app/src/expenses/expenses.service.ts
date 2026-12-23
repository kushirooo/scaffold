import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { AttachmentsService } from '../attachments/attachments.service.js';
import type { UploadedFile } from '../attachments/attachment.types.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { apiError } from '../common/api-error.js';
import { todayInTimeZone } from '../common/date.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ProjectAccessService } from '../projects/project-access.service.js';
import type { CreateExpenseDto } from './dto/create-expense.dto.js';
import type { ListExpensesQueryDto } from './dto/list-expenses-query.dto.js';
import type { UpdateExpenseDto } from './dto/update-expense.dto.js';
import {
  EXPENSE_CHANGED,
  type ExpenseChange,
  type ExpenseChangedPayload,
} from './expense-events.js';
import {
  EXPENSE_SELECT,
  toExpenseResponse,
  type ExpenseRow,
} from './expense.mapper.js';
import {
  canChangeExpense,
  expenseDateInFutureError,
  expenseLockedError,
  isFutureExpenseDate,
  mapExpenseDbError,
  toStoredAmount,
} from './expense.rules.js';
import {
  EDITABLE_EXPENSE_STATUSES,
  EXPENSE_MESSAGES,
  type ExpenseResponse,
  type ExpenseStatusValue,
} from './expense.types.js';

export interface ExpenseMutation {
  message: string;
  data: ExpenseResponse;
}

function notFound(): never {
  throw apiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'The item was not found.');
}

function forbidden(): never {
  throw apiError(
    HttpStatus.FORBIDDEN,
    'FORBIDDEN_ROLE',
    'You do not have permission to do this.',
  );
}

/** A change sends the expense back for approval and clears the decision. */
const RESUBMIT_FIELDS = {
  status: 'PENDING',
  decidedBy: null,
  decidedByName: null,
  decidedAt: null,
  rejectionReason: null,
} as const satisfies Prisma.ExpenseUncheckedUpdateManyInput;

@Injectable()
export class ExpensesService {
  private readonly logger = new Logger(ExpensesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly projectAccess: ProjectAccessService,
    private readonly config: ConfigService,
    private readonly events: EventEmitter2,
    private readonly attachments: AttachmentsService,
  ) {}

  /** Contract 10.1. */
  async createForProject(
    user: AuthenticatedUser,
    projectId: string,
    input: CreateExpenseDto,
  ): Promise<ExpenseMutation> {
    await this.projectAccess.requireProjectManager(user, projectId);
    return this.create(user, projectId, input);
  }

  /** Contract 10.7: Admin only, `projectId` null. */
  async createGeneral(
    user: AuthenticatedUser,
    input: CreateExpenseDto,
  ): Promise<ExpenseMutation> {
    this.requireAdmin(user);
    return this.create(user, null, input);
  }

  /** Contract 10.2. */
  async listForProject(
    user: AuthenticatedUser,
    projectId: string,
    query: ListExpensesQueryDto,
  ): Promise<ExpenseResponse[]> {
    await this.projectAccess.requireProjectManager(user, projectId);
    return this.list(projectId, query);
  }

  /** Contract 10.7: Admin only, `projectId` null. */
  async listGeneral(
    user: AuthenticatedUser,
    query: ListExpensesQueryDto,
  ): Promise<ExpenseResponse[]> {
    this.requireAdmin(user);
    return this.list(null, query);
  }

  /** Contract 10.3. */
  async update(
    user: AuthenticatedUser,
    expenseId: string,
    input: UpdateExpenseDto,
  ): Promise<ExpenseMutation> {
    await this.requireOwnedExpense(user, expenseId);

    const data: Prisma.ExpenseUncheckedUpdateManyInput = {};
    if (input.description !== undefined) {
      data.description = input.description;
    }
    if (input.amount !== undefined) {
      data.amount = toStoredAmount(input.amount);
    }
    if (input.expenseDate !== undefined) {
      this.assertNotFuture(input.expenseDate);
      data.expenseDate = new Date(`${input.expenseDate}T00:00:00.000Z`);
    }
    if (input.category !== undefined) {
      data.category = input.category;
    }
    if (Object.keys(data).length === 0) {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_FAILED',
        EXPENSE_MESSAGES.nothingToUpdate,
      );
    }

    // The row is locked first: the status that picks the message is the one
    // the write sees, even if an Admin decides the expense meanwhile.
    const resubmitted = await this.prisma.$transaction(async (tx) => {
      const locked = await this.requireEditable(tx, expenseId);
      // Editing resubmits a rejected expense; for a pending one it is a no-op.
      await this.writeConditionally(
        expenseId,
        { ...data, ...RESUBMIT_FIELDS },
        tx,
      );
      return locked.status === 'REJECTED';
    });

    const row = await this.readRow(expenseId);
    await this.emitChanged(row, 'UPDATED');
    return {
      message: resubmitted
        ? EXPENSE_MESSAGES.updatedResubmitted
        : EXPENSE_MESSAGES.updated,
      data: toExpenseResponse(row),
    };
  }

  /** Contract 10.4: a soft delete. */
  async remove(
    user: AuthenticatedUser,
    expenseId: string,
  ): Promise<{ message: string; data: { id: string } }> {
    const existing = await this.requireOwnedExpense(user, expenseId);

    if (!canChangeExpense(existing.status)) {
      throw expenseLockedError();
    }

    await this.writeConditionally(expenseId, { deletedAt: new Date() });

    await this.emitChanged(existing, 'DELETED');
    return {
      message: EXPENSE_MESSAGES.deleted,
      data: { id: expenseId },
    };
  }

  /**
   * Contract 10.5: upload or replace the receipt. The new attachment, the
   * link on the expense and the delete of the old attachment are one
   * transaction, so a failure leaves no orphan file.
   */
  async uploadReceipt(
    user: AuthenticatedUser,
    expenseId: string,
    file: UploadedFile | undefined,
  ): Promise<ExpenseMutation> {
    await this.requireOwnedExpense(user, expenseId);

    const { newId, resubmitted } = await this.prisma.$transaction(
      async (tx) => {
        const locked = await this.requireEditable(tx, expenseId);
        const stored = await this.attachments.store({
          file,
          kind: 'RECEIPT',
          uploader: user,
          tx,
        });
        await this.writeConditionally(
          expenseId,
          { receiptId: stored.id, ...RESUBMIT_FIELDS },
          tx,
        );
        // After the update: the foreign key no longer points at the old file.
        if (locked.receiptId) {
          await this.attachments.delete(locked.receiptId, tx);
        }
        return {
          newId: stored.id,
          resubmitted: locked.status === 'REJECTED',
        };
      },
    );

    await this.attachments.emitStored(newId);
    const row = await this.readRow(expenseId);
    await this.emitChanged(row, 'RECEIPT_ADDED');
    return {
      message: resubmitted
        ? EXPENSE_MESSAGES.receiptUploadedResubmitted
        : EXPENSE_MESSAGES.receiptUploaded,
      data: toExpenseResponse(row),
    };
  }

  /** Contract 10.6: remove the receipt and its file. */
  async removeReceipt(
    user: AuthenticatedUser,
    expenseId: string,
  ): Promise<ExpenseMutation> {
    await this.requireOwnedExpense(user, expenseId);

    const resubmitted = await this.prisma.$transaction(async (tx) => {
      const locked = await this.requireEditable(tx, expenseId);
      if (!locked.receiptId) {
        notFound();
      }
      await this.writeConditionally(
        expenseId,
        { receiptId: null, ...RESUBMIT_FIELDS },
        tx,
      );
      await this.attachments.delete(locked.receiptId, tx);
      return locked.status === 'REJECTED';
    });

    const row = await this.readRow(expenseId);
    await this.emitChanged(row, 'RECEIPT_REMOVED');
    return {
      message: resubmitted
        ? EXPENSE_MESSAGES.receiptRemovedResubmitted
        : EXPENSE_MESSAGES.receiptRemoved,
      data: toExpenseResponse(row),
    };
  }

  /**
   * The access rules of the `/expenses/:expenseId` routes (contract 1.5,
   * 10.3). Returns the expense row; later cards reuse it for receipts.
   *
   * 1. VIEWER and WORKER: 403 before any lookup.
   * 2. Missing, soft-deleted or archived project: 404.
   * 3. PROJECT_MANAGER: a general expense or another PM's project: 404.
   * 4. ADMIN: a project expense: 403 (visible in the queue, not editable).
   */
  async requireOwnedExpense(
    user: AuthenticatedUser,
    expenseId: string,
  ): Promise<ExpenseRow> {
    if (user.role !== 'ADMIN' && user.role !== 'PROJECT_MANAGER') {
      forbidden();
    }

    const row = await this.prisma.expense.findFirst({
      where: { id: expenseId, deletedAt: null },
      select: EXPENSE_SELECT,
    });
    if (!row || row.project?.isArchived) {
      notFound();
    }

    if (user.role === 'PROJECT_MANAGER') {
      if (!row.projectId || row.project?.ownerId !== user.id) {
        notFound();
      }
    } else if (row.projectId) {
      forbidden();
    }

    return row;
  }

  /**
   * Emit `EXPENSE_CHANGED` after a committed change. A listener failure is
   * logged (event, expense id, error name only) and never fails the request.
   */
  async emitChanged(
    expense: { id: string; projectId: string | null },
    change: ExpenseChange,
  ): Promise<void> {
    const payload: ExpenseChangedPayload = {
      expenseId: expense.id,
      projectId: expense.projectId,
      change,
    };
    try {
      await this.events.emitAsync(EXPENSE_CHANGED, payload);
    } catch (error) {
      const name = error instanceof Error ? error.name : typeof error;
      this.logger.error(
        `Listener failed: event=${EXPENSE_CHANGED} expenseId=${expense.id} error=${name}`,
      );
    }
  }

  /** Admin only: any other role gets 403 before any lookup. */
  requireAdmin(user: AuthenticatedUser): void {
    if (user.role !== 'ADMIN') {
      forbidden();
    }
  }

  private async create(
    user: AuthenticatedUser,
    projectId: string | null,
    input: CreateExpenseDto,
  ): Promise<ExpenseMutation> {
    this.assertNotFuture(input.expenseDate);

    const row = await this.prisma.expense.create({
      data: {
        projectId,
        description: input.description,
        amount: toStoredAmount(input.amount),
        expenseDate: new Date(`${input.expenseDate}T00:00:00.000Z`),
        category: input.category,
        status: 'PENDING',
        submittedBy: user.id,
        submittedByName: user.fullName,
      },
      select: EXPENSE_SELECT,
    });

    await this.emitChanged(row, 'CREATED');
    return {
      message: EXPENSE_MESSAGES.recorded,
      data: toExpenseResponse(row),
    };
  }

  private async list(
    projectId: string | null,
    query: ListExpensesQueryDto,
  ): Promise<ExpenseResponse[]> {
    const order = query.order ?? 'desc';
    const rows = await this.prisma.expense.findMany({
      where: {
        projectId,
        deletedAt: null,
        ...(query.status ? { status: query.status } : {}),
        ...(query.category ? { category: query.category } : {}),
      },
      orderBy: [{ expenseDate: order }, { createdAt: order }, { id: order }],
      select: EXPENSE_SELECT,
    });
    return rows.map(toExpenseResponse);
  }

  private assertNotFuture(expenseDate: string): void {
    const today = todayInTimeZone(
      this.config.getOrThrow<string>('APP_TIMEZONE'),
    );
    if (isFutureExpenseDate(expenseDate, today)) {
      throw expenseDateInFutureError();
    }
  }

  /**
   * Lock the expense row for this transaction and read its status and receipt
   * id. Two uploads cannot both replace the same file and orphan one, and an
   * Admin decision cannot slip in between the read and the write. Null when
   * the row does not exist.
   */
  private async lockReceiptId(
    tx: Prisma.TransactionClient,
    expenseId: string,
  ): Promise<{ status: ExpenseStatusValue; receiptId: string | null } | null> {
    const rows = await tx.$queryRaw<
      Array<{ status: ExpenseStatusValue; receipt_id: string | null }>
    >`
      SELECT status::text AS status, receipt_id
      FROM expenses
      WHERE id = ${expenseId}::uuid
      FOR UPDATE
    `;
    const row = rows[0];
    return row ? { status: row.status, receiptId: row.receipt_id } : null;
  }

  /**
   * Lock the row, then decide from the locked status: 404 when it is gone,
   * 409 `EXPENSE_LOCKED` when it is approved.
   */
  private async requireEditable(
    tx: Prisma.TransactionClient,
    expenseId: string,
  ): Promise<{ status: ExpenseStatusValue; receiptId: string | null }> {
    const locked = await this.lockReceiptId(tx, expenseId);
    if (!locked) {
      notFound();
    }
    if (!canChangeExpense(locked.status)) {
      throw expenseLockedError();
    }
    return locked;
  }

  private async readRow(expenseId: string): Promise<ExpenseRow> {
    return this.prisma.expense.findUniqueOrThrow({
      where: { id: expenseId },
      select: EXPENSE_SELECT,
    });
  }

  /**
   * One conditional write: it only matches a live PENDING or REJECTED row
   * (contract 10.3). When nothing matched, read again to say why.
   */
  private async writeConditionally(
    expenseId: string,
    data: Prisma.ExpenseUncheckedUpdateManyInput,
    db: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<void> {
    let count: number;
    try {
      ({ count } = await db.expense.updateMany({
        where: {
          id: expenseId,
          deletedAt: null,
          status: { in: [...EDITABLE_EXPENSE_STATUSES] },
        },
        data,
      }));
    } catch (error) {
      throw mapExpenseDbError(error);
    }

    if (count > 0) {
      return;
    }

    const current = await db.expense.findUnique({
      where: { id: expenseId },
      select: { status: true, deletedAt: true },
    });
    if (!current || current.deletedAt) {
      notFound();
    }
    if (current.status === 'APPROVED') {
      throw expenseLockedError();
    }
    notFound();
  }
}
