import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { ApiSingleMessageFilter } from '../common/filters/api-single-message.filter.js';
import { ParseUuidPipe } from '../common/pipes/parse-uuid.pipe.js';
import { ProjectAccessService } from '../projects/project-access.service.js';
import { CreateDelayAnalysisDto } from './dto/create-delay-analysis.dto.js';
import { DelayAnalysisService } from './delay-analysis.service.js';

/** Contract 13.2 and 13.3. The PM of the project only. */
@Controller('projects/:projectId/delay-analyses')
@UseGuards(JwtAuthGuard)
@UseFilters(ApiSingleMessageFilter)
export class DelayAnalysesController {
  constructor(
    private readonly access: ProjectAccessService,
    private readonly analyses: DelayAnalysisService,
  ) {}

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', ParseUuidPipe) projectId: string,
  ) {
    await this.access.requireProjectManager(user, projectId);
    const data = await this.analyses.list(projectId);
    return { data };
  }

  /** Can take up to 90 seconds when the model is slow (contract 1.1). */
  @Post()
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', ParseUuidPipe) projectId: string,
    @Body() _body: CreateDelayAnalysisDto,
  ) {
    await this.access.requireProjectManager(user, projectId);
    const data = await this.analyses.analyseNow(user, projectId);
    return { message: 'Delay analysis created.', data };
  }
}
