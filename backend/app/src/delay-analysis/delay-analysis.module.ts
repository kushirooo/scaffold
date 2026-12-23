import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { BudgetModule } from '../budget/budget.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { DelayAnalysesController } from './delay-analyses.controller.js';
import { DelayAnalysisController } from './delay-analysis.controller.js';
import { DelayAnalysisJob } from './delay-analysis.job.js';
import { DelayAnalysisService } from './delay-analysis.service.js';
import { DelayIndicatorsService } from './delay-indicators.service.js';

/**
 * US11 delay analysis. `DelayIndicatorsService` and `DelayAnalysisService` are
 * used by the automatic job `DelayAnalysisJob`.
 */
@Module({
  imports: [AuthModule, ProjectsModule, BudgetModule, AiModule],
  controllers: [DelayAnalysisController, DelayAnalysesController],
  providers: [DelayIndicatorsService, DelayAnalysisService, DelayAnalysisJob],
  exports: [DelayIndicatorsService, DelayAnalysisService],
})
export class DelayAnalysisModule {}
