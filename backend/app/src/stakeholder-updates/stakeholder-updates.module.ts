import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { PublicModule } from '../public/public.module.js';
import { MilestoneShareDecisionsService } from './milestone-share-decisions.service.js';
import { MilestoneSharesService } from './milestone-shares.service.js';
import { ProgressPublisherService } from './progress-publisher.service.js';
import { ProgressUpdatesService } from './progress-updates.service.js';
import { PublicProgressService } from './public-progress.service.js';
import { StakeholderRolesGuard } from './roles.guard.js';
import { StakeholderUpdatesJob } from './stakeholder-updates.job.js';
import {
  MilestoneShareController,
  MilestoneSharesController,
  ProgressUpdatesController,
  ProjectMilestoneSharesController,
  PublicProgressUpdatesController,
} from './stakeholder-updates.controllers.js';
import { StakeholderViewService } from './stakeholder-view.service.js';

/**
 * US13 stakeholder progress updates. `AiModule` supplies the job runner for
 * the 5-minute evaluation; `PublicModule` the public rate limit.
 */
@Module({
  imports: [AuthModule, ProjectsModule, AiModule, PublicModule],
  controllers: [
    ProjectMilestoneSharesController,
    MilestoneShareController,
    MilestoneSharesController,
    ProgressUpdatesController,
    PublicProgressUpdatesController,
  ],
  providers: [
    StakeholderRolesGuard,
    StakeholderViewService,
    ProgressPublisherService,
    MilestoneSharesService,
    MilestoneShareDecisionsService,
    ProgressUpdatesService,
    PublicProgressService,
    StakeholderUpdatesJob,
  ],
  exports: [ProgressPublisherService],
})
export class StakeholderUpdatesModule {}
