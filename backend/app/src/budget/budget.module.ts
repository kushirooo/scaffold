import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { BudgetController } from './budget.controller.js';
import { BudgetSummaryService } from './budget-summary.service.js';

/**
 * US09 budget summary. `BudgetSummaryService` is exported for the budget
 * alerts, the AI summaries, the delay analysis and the assistant.
 */
@Module({
  imports: [AuthModule, ProjectsModule],
  controllers: [BudgetController],
  providers: [BudgetSummaryService],
  exports: [BudgetSummaryService],
})
export class BudgetModule {}
