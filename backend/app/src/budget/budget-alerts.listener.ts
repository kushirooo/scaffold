import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  EXPENSE_CHANGED,
  type ExpenseChangedPayload,
} from '../expenses/expense-events.js';
import { BudgetAlertService } from './budget-alert.service.js';

/**
 * Runs the alert check after every committed expense change on a project
 * (contract 4.3). No `async` option: `emitAsync` in `ExpensesService` waits
 * for it, so the notification exists when the request returns. It never
 * throws: a failure must not fail the expense request.
 */
@Injectable()
export class BudgetAlertsListener {
  private readonly logger = new Logger(BudgetAlertsListener.name);

  constructor(private readonly alerts: BudgetAlertService) {}

  @OnEvent(EXPENSE_CHANGED)
  async onExpenseChanged(payload: ExpenseChangedPayload): Promise<void> {
    if (payload.projectId === null) {
      return;
    }
    try {
      await this.alerts.evaluate(payload.projectId);
    } catch (error) {
      this.logger.error({
        event: EXPENSE_CHANGED,
        projectId: payload.projectId,
        error: error instanceof Error ? error.name : typeof error,
      });
    }
  }
}
