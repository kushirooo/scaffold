import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import type { Response } from 'express';
import { AllowRoles, RoleAccessGuard } from '../assistant/role-access.guard.js';
import { AttachmentUploadInterceptor } from '../attachments/attachment-upload.interceptor.js';
import type { UploadedFile as ImpactUpload } from '../attachments/attachment.types.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { ApiSingleMessageFilter } from '../common/filters/api-single-message.filter.js';
import { ParseUuidPipe } from '../common/pipes/parse-uuid.pipe.js';
import { setPublicCache } from '../public/public-cache.js';
import { PublicRateLimitGuard } from '../public/public-rate-limit.guard.js';
import {
  CreateImpactDto,
  ImpactQueueDto,
  UnverifyImpactDto,
  UpdateImpactDto,
  VerifyImpactDto,
} from './impact.dto.js';
import { ImpactService } from './impact.service.js';
import { PublicImpactService } from './public-impact.service.js';

@Controller('projects/:projectId/impact-entries')
@UseGuards(JwtAuthGuard, RoleAccessGuard)
@UseFilters(ApiSingleMessageFilter)
@AllowRoles('PROJECT_MANAGER', 'ADMIN')
export class ProjectImpactController {
  constructor(private readonly impact: ImpactService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', ParseUuidPipe) id: string,
  ) {
    return this.impact.list(user, id);
  }

  @Post()
  @AllowRoles('PROJECT_MANAGER')
  @Header('Cache-Control', 'no-store')
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', ParseUuidPipe) id: string,
    @Body() body: CreateImpactDto,
  ) {
    return this.impact.create(user, id, body);
  }
}

@Controller('impact-entries')
@UseGuards(JwtAuthGuard, RoleAccessGuard)
@UseFilters(ApiSingleMessageFilter)
@AllowRoles('PROJECT_MANAGER', 'ADMIN')
export class ImpactController {
  constructor(private readonly impact: ImpactService) {}

  @Get()
  @AllowRoles('ADMIN')
  @Header('Cache-Control', 'no-store')
  queue(@Query() query: ImpactQueueDto) {
    return this.impact.queue(query.status);
  }

  @Patch(':entryId')
  @Header('Cache-Control', 'no-store')
  edit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('entryId', ParseUuidPipe) id: string,
    @Body() body: UpdateImpactDto,
  ) {
    return this.impact.edit(user, id, body);
  }

  @Delete(':entryId')
  @Header('Cache-Control', 'no-store')
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('entryId', ParseUuidPipe) id: string,
  ) {
    return this.impact.remove(user, id);
  }

  @Post(':entryId/files')
  @Header('Cache-Control', 'no-store')
  @UseInterceptors(AttachmentUploadInterceptor)
  addFile(
    @CurrentUser() user: AuthenticatedUser,
    @Param('entryId', ParseUuidPipe) id: string,
    @UploadedFile() file: ImpactUpload | undefined,
  ) {
    return this.impact.addFile(user, id, file);
  }

  @Delete(':entryId/files/:attachmentId')
  @Header('Cache-Control', 'no-store')
  removeFile(
    @CurrentUser() user: AuthenticatedUser,
    @Param('entryId', ParseUuidPipe) id: string,
    @Param('attachmentId', ParseUuidPipe) attachmentId: string,
  ) {
    return this.impact.removeFile(user, id, attachmentId);
  }

  @Post(':entryId/verify')
  @AllowRoles('ADMIN')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  verify(
    @CurrentUser() user: AuthenticatedUser,
    @Param('entryId', ParseUuidPipe) id: string,
    @Body() body: VerifyImpactDto,
  ) {
    return this.impact.verify(user, id, body.expectedUpdatedAt);
  }

  @Post(':entryId/unverify')
  @AllowRoles('ADMIN')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  unverify(
    @CurrentUser() user: AuthenticatedUser,
    @Param('entryId', ParseUuidPipe) id: string,
    @Body() body: UnverifyImpactDto,
  ) {
    return this.impact.unverify(user, id, body.reason);
  }

  @Get(':entryId/history')
  @Header('Cache-Control', 'no-store')
  history(
    @CurrentUser() user: AuthenticatedUser,
    @Param('entryId', ParseUuidPipe) id: string,
  ) {
    return this.impact.history(user, id);
  }
}

@Controller('public/projects/:listingId/impact')
@UseGuards(PublicRateLimitGuard)
@UseFilters(ApiSingleMessageFilter)
export class PublicImpactController {
  constructor(private readonly impact: PublicImpactService) {}

  @Get()
  get(
    @Param('listingId', ParseUuidPipe) id: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    setPublicCache(response);
    return this.impact.get(id);
  }

  @Get('history')
  history(
    @Param('listingId', ParseUuidPipe) id: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    setPublicCache(response);
    return this.impact.history(id);
  }
}
