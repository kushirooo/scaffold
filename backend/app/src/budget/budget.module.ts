import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { BudgetAlertService } from './budget-alert.service.js';
import { BudgetAlertsJob } from './budget-alerts.job.js';
import { BudgetAlertsListener } from './budget-alerts.listener.js';
import { BudgetController } from './budget.controller.js';
import { BudgetSummaryService } from './budget-summary.service.js';

/**
 * US09 budget summary and alerts. `BudgetSummaryService` and
 * `BudgetAlertService` are exported for the AI summaries, the delay analysis
 * and the assistant. `AiModule` supplies the job runner for the 30-minute
 * check.
 */
@Module({
  imports: [AuthModule, ProjectsModule, AiModule],
  controllers: [BudgetController],
  providers: [
    BudgetSummaryService,
    BudgetAlertService,
    BudgetAlertsListener,
    BudgetAlertsJob,
  ],
  exports: [BudgetSummaryService, BudgetAlertService],
})
export class BudgetModule {}
