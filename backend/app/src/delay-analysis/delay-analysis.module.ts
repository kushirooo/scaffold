import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { BudgetModule } from '../budget/budget.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { DelayAnalysisController } from './delay-analysis.controller.js';
import { DelayIndicatorsService } from './delay-indicators.service.js';

/**
 * US11 delay analysis. `DelayIndicatorsService` is exported for the AI
 * analysis (card 11b) and its job (card 11c).
 */
@Module({
  imports: [AuthModule, ProjectsModule, BudgetModule],
  controllers: [DelayAnalysisController],
  providers: [DelayIndicatorsService],
  exports: [DelayIndicatorsService],
})
export class DelayAnalysisModule {}
