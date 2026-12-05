import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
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
import { CreateDelayDto } from './dto/create-delay.dto.js';
import { ListDelaysQueryDto } from './dto/list-delays-query.dto.js';
import { DelaysService } from './delays.service.js';

@Controller()
@UseGuards(JwtAuthGuard)
@UseFilters(ApiSingleMessageFilter)
export class DelaysController {
  constructor(private readonly delays: DelaysService) {}

  @Post('projects/:projectId/delays')
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', ParseUuidPipe) projectId: string,
    @Body() input: CreateDelayDto,
  ) {
    const data = await this.delays.create(user, projectId, input);
    return { message: 'Delay cause logged successfully.', data };
  }

  @Get('projects/:projectId/delays/export')
  async export(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', ParseUuidPipe) projectId: string,
    @Query() query: ListDelaysQueryDto,
    @Res() response: Response,
  ): Promise<void> {
    const csv = await this.delays.exportCsv(user, projectId, query);
    response
      .status(200)
      .type('text/csv; charset=utf-8')
      .setHeader(
        'Content-Disposition',
        `attachment; filename="project-${projectId}-delay-causes.csv"`,
      )
      .send(csv);
  }

  @Get('projects/:projectId/delays/analytics')
  async analytics(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', ParseUuidPipe) projectId: string,
  ) {
    const data = await this.delays.analytics(user, projectId);
    return { data };
  }

  @Get('projects/:projectId/delays')
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', ParseUuidPipe) projectId: string,
    @Query() query: ListDelaysQueryDto,
  ) {
    const data = await this.delays.list(user, projectId, query);
    return { data };
  }
}
