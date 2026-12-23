import { Module } from '@nestjs/common';
import { AttachmentsModule } from '../attachments/attachments.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { ExpenseApprovalsService } from './expense-approvals.service.js';
import { ExpenseReceiptAccess } from './expense-receipt-access.js';
import { ExpensesController } from './expenses.controller.js';
import { ExpensesService } from './expenses.service.js';
import { ProjectExpensesController } from './project-expenses.controller.js';

/**
 * US08 expenses. `AttachmentsModule` stores receipts; `ExpenseReceiptAccess`
 * registers the `RECEIPT` download check when the module starts.
 */
@Module({
  imports: [AuthModule, ProjectsModule, AttachmentsModule],
  controllers: [ProjectExpensesController, ExpensesController],
  providers: [ExpensesService, ExpenseApprovalsService, ExpenseReceiptAccess],
  exports: [ExpensesService],
})
export class ExpensesModule {}
