import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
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
import { PublicRateLimitGuard } from '../public/public-rate-limit.guard.js';
import { setPublicCache } from '../public/public-cache.js';
import { ApproveShareDto, RejectShareDto } from './dto/decide-share.dto.js';
import {
  ProgressUpdatesQueryDto,
  ShareQueueQueryDto,
} from './dto/queries.dto.js';
import { ShareMilestoneDto } from './dto/share-milestone.dto.js';
import { MilestoneShareDecisionsService } from './milestone-share-decisions.service.js';
import { MilestoneSharesService } from './milestone-shares.service.js';
import { ProgressUpdatesService } from './progress-updates.service.js';
import { PublicProgressService } from './public-progress.service.js';
import { AllowRoles, StakeholderRolesGuard } from './roles.guard.js';

/** Contract 10.1. */
@Controller('projects/:projectId/milestone-shares')
@UseGuards(JwtAuthGuard, StakeholderRolesGuard)
@UseFilters(ApiSingleMessageFilter)
export class ProjectMilestoneSharesController {
  constructor(private readonly shares: MilestoneSharesService) {}

  @Get()
  @AllowRoles('PROJECT_MANAGER')
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', ParseUuidPipe) projectId: string,
  ) {
    const data = await this.shares.listForProject(user, projectId);
    return { data };
  }
}

/** Contract 10.2 and 10.3. */
@Controller('milestones/:milestoneId/share')
@UseGuards(JwtAuthGuard, StakeholderRolesGuard)
@UseFilters(ApiSingleMessageFilter)
export class MilestoneShareController {
  constructor(private readonly shares: MilestoneSharesService) {}

  @Put()
  @AllowRoles('PROJECT_MANAGER')
  async put(
    @CurrentUser() user: AuthenticatedUser,
    @Param('milestoneId', ParseUuidPipe) milestoneId: string,
    @Body() input: ShareMilestoneDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.shares.put(user, milestoneId, input);
    response.status(result.created ? 201 : 200);
    return { message: result.message, data: result.data };
  }

  @Delete()
  @AllowRoles('PROJECT_MANAGER')
  withdraw(
    @CurrentUser() user: AuthenticatedUser,
    @Param('milestoneId', ParseUuidPipe) milestoneId: string,
  ) {
    return this.shares.withdraw(user, milestoneId);
  }
}

/** Contract 10.4 to 10.6. */
@Controller('milestone-shares')
@UseGuards(JwtAuthGuard, StakeholderRolesGuard)
@UseFilters(ApiSingleMessageFilter)
@AllowRoles('ADMIN')
export class MilestoneSharesController {
  constructor(private readonly decisions: MilestoneShareDecisionsService) {}

  @Get()
  async queue(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ShareQueueQueryDto,
  ) {
    const data = await this.decisions.queue(user, query);
    return { data };
  }

  @Post(':milestoneId/approve')
  @HttpCode(200)
  approve(
    @CurrentUser() user: AuthenticatedUser,
    @Param('milestoneId', ParseUuidPipe) milestoneId: string,
    @Body() input: ApproveShareDto,
  ) {
    return this.decisions.approve(user, milestoneId, input.expectedUpdatedAt);
  }

  @Post(':milestoneId/reject')
  @HttpCode(200)
  reject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('milestoneId', ParseUuidPipe) milestoneId: string,
    @Body() input: RejectShareDto,
  ) {
    return this.decisions.reject(
      user,
      milestoneId,
      input.expectedUpdatedAt,
      input.reason,
    );
  }
}

/** Contract 10.7 to 10.9. */
@Controller('progress-updates')
@UseGuards(JwtAuthGuard, StakeholderRolesGuard)
@UseFilters(ApiSingleMessageFilter)
@AllowRoles('ADMIN')
export class ProgressUpdatesController {
  constructor(private readonly updates: ProgressUpdatesService) {}

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ProgressUpdatesQueryDto,
  ) {
    const data = await this.updates.list(user, query);
    return { data };
  }

  @Post(':updateId/pin')
  @HttpCode(200)
  pin(
    @CurrentUser() user: AuthenticatedUser,
    @Param('updateId', ParseUuidPipe) updateId: string,
  ) {
    return this.updates.pin(user, updateId);
  }

  @Delete(':updateId/pin')
  unpin(
    @CurrentUser() user: AuthenticatedUser,
    @Param('updateId', ParseUuidPipe) updateId: string,
  ) {
    return this.updates.unpin(user, updateId);
  }
}

/**
 * Contract 10.10. No `JwtAuthGuard`: the route never reads the cookie, so the
 * body is the same with or without one.
 */
@Controller('public/progress-updates')
@UseGuards(PublicRateLimitGuard)
@UseFilters(ApiSingleMessageFilter)
export class PublicProgressUpdatesController {
  constructor(private readonly publicUpdates: PublicProgressService) {}

  @Get()
  async get(@Res({ passthrough: true }) response: Response) {
    const data = await this.publicUpdates.get();
    setPublicCache(response);
    return { data };
  }
}
