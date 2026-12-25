import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { ApiSingleMessageFilter } from '../common/filters/api-single-message.filter.js';
import { ParseUuidPipe } from '../common/pipes/parse-uuid.pipe.js';
import { GenerateSummaryDto } from './summary.dto.js';
import { SummariesService } from './summaries.service.js';

@Controller()
@UseGuards(JwtAuthGuard)
@UseFilters(ApiSingleMessageFilter)
export class SummariesController {
  constructor(private readonly summaries: SummariesService) {}

  @Get('projects/:projectId/ai-summaries')
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', ParseUuidPipe) projectId: string,
  ) {
    return this.summaries.list(user, projectId);
  }

  @Post('projects/:projectId/ai-summaries')
  generate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', ParseUuidPipe) projectId: string,
    @Body() input: GenerateSummaryDto,
  ) {
    return this.summaries.generate(user, projectId, input.focus);
  }

  @Get('ai-summaries/digest')
  digest(@CurrentUser() user: AuthenticatedUser) {
    return this.summaries.digest(user);
  }
}
