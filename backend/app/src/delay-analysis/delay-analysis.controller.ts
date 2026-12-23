import { Controller, Get, Param, UseFilters, UseGuards } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { ApiSingleMessageFilter } from '../common/filters/api-single-message.filter.js';
import { ParseUuidPipe } from '../common/pipes/parse-uuid.pipe.js';
import { ProjectAccessService } from '../projects/project-access.service.js';
import { DelayIndicatorsService } from './delay-indicators.service.js';

/** Contract 13.1. The PM of the project only. No AI is used. */
@Controller('projects/:projectId/delay-indicators')
@UseGuards(JwtAuthGuard)
@UseFilters(ApiSingleMessageFilter)
export class DelayAnalysisController {
  constructor(
    private readonly access: ProjectAccessService,
    private readonly indicators: DelayIndicatorsService,
  ) {}

  @Get()
  async get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', ParseUuidPipe) projectId: string,
  ) {
    await this.access.requireProjectManager(user, projectId);
    const { indicators } = await this.indicators.snapshot(projectId);
    return { data: indicators };
  }
}
