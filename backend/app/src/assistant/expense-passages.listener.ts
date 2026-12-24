import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { toDateOnly } from '../common/date.js';
import {
  EXPENSE_CHANGED,
  type ExpenseChangedPayload,
} from '../expenses/expense-events.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { receiptLabel } from './knowledge-labels.js';

/**
 * Keeps the receipt passages in step with the expense (contract 10.4). A
 * deleted expense loses its passages, so the assistant no longer finds it. An
 * edited expense gives its passages the new label. Replacing or removing the
 * receipt already cascades. No `async` option: the expense service awaits the
 * listener. It never throws.
 */
@Injectable()
export class ExpensePassagesListener {
  private readonly logger = new Logger(ExpensePassagesListener.name);

  constructor(private readonly prisma: PrismaService) {}

  @OnEvent(EXPENSE_CHANGED)
  async onExpenseChanged(payload: ExpenseChangedPayload): Promise<void> {
    if (payload.change !== 'DELETED' && payload.change !== 'UPDATED') return;
    try {
      const expense = await this.prisma.expense.findUnique({
        where: { id: payload.expenseId },
        select: { receiptId: true, description: true, expenseDate: true },
      });
      if (!expense?.receiptId) return;
      if (payload.change === 'DELETED') {
        await this.prisma.knowledgeChunk.deleteMany({
          where: { attachmentId: expense.receiptId, sourceType: 'RECEIPT' },
        });
        return;
      }
      await this.prisma.knowledgeChunk.updateMany({
        where: { attachmentId: expense.receiptId, sourceType: 'RECEIPT' },
        data: {
          label: receiptLabel(
            expense.description,
            toDateOnly(expense.expenseDate),
          ),
        },
      });
    } catch (error) {
      this.logger.error({
        event: EXPENSE_CHANGED,
        expenseId: payload.expenseId,
        error: error instanceof Error ? error.name : typeof error,
      });
    }
  }
}
