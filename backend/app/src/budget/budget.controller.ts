import {
  Controller,
  Get,
  Param,
  Res,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { ApiSingleMessageFilter } from '../common/filters/api-single-message.filter.js';
import { ParseUuidPipe } from '../common/pipes/parse-uuid.pipe.js';
import { ProjectAccessService } from '../projects/project-access.service.js';
import { BudgetSummaryService } from './budget-summary.service.js';

/** Contract 11.1 and 11.2. The PM of the project only. */
@Controller('projects/:projectId/budget-summary')
@UseGuards(JwtAuthGuard)
@UseFilters(ApiSingleMessageFilter)
export class BudgetController {
  constructor(
    private readonly access: ProjectAccessService,
    private readonly summaries: BudgetSummaryService,
  ) {}

  @Get()
  async summary(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', ParseUuidPipe) projectId: string,
  ) {
    await this.access.requireProjectManager(user, projectId);
    const data = await this.summaries.summary(projectId);
    return { data };
  }

  @Get('export')
  async export(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', ParseUuidPipe) projectId: string,
    @Res() response: Response,
  ): Promise<void> {
    await this.access.requireProjectManager(user, projectId);
    const { filename, csv } = await this.summaries.exportCsv(projectId);
    response
      .status(200)
      .type('text/csv; charset=utf-8')
      .setHeader('Content-Disposition', `attachment; filename="${filename}"`)
      .send(csv);
  }
}
