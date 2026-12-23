import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { BudgetModule } from '../budget/budget.module.js';
import { DailySummariesJob } from './daily-summaries.job.js';
import { SummariesController } from './summaries.controller.js';
import { SummariesService } from './summaries.service.js';

@Module({
  imports: [AuthModule, AiModule, BudgetModule],
  controllers: [SummariesController],
  providers: [SummariesService, DailySummariesJob],
  exports: [SummariesService],
})
export class SummariesModule {}
