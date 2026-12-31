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
import type { UploadedFile as GalleryUpload } from '../attachments/attachment.types.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { ApiSingleMessageFilter } from '../common/filters/api-single-message.filter.js';
import { ParseUuidPipe } from '../common/pipes/parse-uuid.pipe.js';
import { setPublicCache } from '../public/public-cache.js';
import { PublicRateLimitGuard } from '../public/public-rate-limit.guard.js';
import {
  AddGalleryImageDto,
  CreateGalleryDto,
  FeatureGalleryDto,
  GalleryQueueDto,
  PublicGalleryQueryDto,
  RejectGalleryDto,
  RemoveGalleryDto,
  ReviewGalleryDto,
  UpdateGalleryDto,
} from './gallery.dto.js';
import { GalleryService } from './gallery.service.js';
import { PublicGalleryService } from './public-gallery.service.js';

@Controller('projects/:projectId/gallery-listing')
@UseGuards(JwtAuthGuard, RoleAccessGuard)
@UseFilters(ApiSingleMessageFilter)
@AllowRoles('PROJECT_MANAGER')
export class ProjectGalleryController {
  constructor(private readonly gallery: GalleryService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', ParseUuidPipe) id: string,
  ) {
    return this.gallery.get(user, id);
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  submit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', ParseUuidPipe) id: string,
    @Body() body: CreateGalleryDto,
  ) {
    return this.gallery.submit(user, id, body);
  }

  @Patch()
  @Header('Cache-Control', 'no-store')
  edit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', ParseUuidPipe) id: string,
    @Body() body: UpdateGalleryDto,
  ) {
    return this.gallery.edit(user, id, body);
  }

  @Post('images')
  @Header('Cache-Control', 'no-store')
  @UseInterceptors(AttachmentUploadInterceptor)
  upload(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', ParseUuidPipe) id: string,
    @UploadedFile() file: GalleryUpload | undefined,
    @Body() body: AddGalleryImageDto,
  ) {
    return this.gallery.upload(user, id, file, body.caption);
  }

  @Delete('images/:attachmentId')
  @Header('Cache-Control', 'no-store')
  deleteImage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', ParseUuidPipe) id: string,
    @Param('attachmentId', ParseUuidPipe) attachmentId: string,
  ) {
    return this.gallery.deleteImage(user, id, attachmentId);
  }
}

@Controller('gallery-listings')
@UseGuards(JwtAuthGuard, RoleAccessGuard)
@UseFilters(ApiSingleMessageFilter)
@AllowRoles('ADMIN')
export class GalleryModerationController {
  constructor(private readonly gallery: GalleryService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  queue(@Query() query: GalleryQueueDto) {
    return this.gallery.queue(query.status);
  }

  @Post(':listingId/approve')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  approve(
    @CurrentUser() user: AuthenticatedUser,
    @Param('listingId', ParseUuidPipe) id: string,
    @Body() body: ReviewGalleryDto,
  ) {
    return this.gallery.decide(user, id, body.expectedUpdatedAt);
  }

  @Post(':listingId/reject')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  reject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('listingId', ParseUuidPipe) id: string,
    @Body() body: RejectGalleryDto,
  ) {
    return this.gallery.decide(user, id, body.expectedUpdatedAt, body.reason);
  }

  @Post(':listingId/feature')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  feature(
    @CurrentUser() user: AuthenticatedUser,
    @Param('listingId', ParseUuidPipe) id: string,
    @Body() body: FeatureGalleryDto,
  ) {
    return this.gallery.feature(user, id, body.featured);
  }

  @Post(':listingId/remove')
  @AllowRoles('ADMIN', 'PROJECT_MANAGER')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('listingId', ParseUuidPipe) id: string,
    @Body() body: RemoveGalleryDto,
  ) {
    return this.gallery.remove(user, id, body.reason);
  }
}

@Controller('public/projects')
@UseGuards(PublicRateLimitGuard)
@UseFilters(ApiSingleMessageFilter)
export class PublicGalleryController {
  constructor(private readonly gallery: PublicGalleryService) {}

  @Get()
  list(
    @Query() query: PublicGalleryQueryDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    setPublicCache(response);
    return this.gallery.list(query.filter);
  }

  @Get(':listingId')
  get(
    @Param('listingId', ParseUuidPipe) id: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    setPublicCache(response);
    return this.gallery.get(id);
  }
}
