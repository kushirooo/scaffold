import { Module } from '@nestjs/common';
import { RoleAccessGuard } from '../assistant/role-access.guard.js';
import { AttachmentsModule } from '../attachments/attachments.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { PublicFilesController } from '../public/public-files.controller.js';
import { PublicModule } from '../public/public.module.js';
import {
  GalleryModerationController,
  ProjectGalleryController,
  PublicGalleryController,
} from './gallery.controller.js';
import { GalleryService } from './gallery.service.js';
import { PublicGalleryService } from './public-gallery.service.js';

@Module({
  imports: [AuthModule, AttachmentsModule, PublicModule],
  controllers: [
    ProjectGalleryController,
    GalleryModerationController,
    PublicGalleryController,
    PublicFilesController,
  ],
  providers: [RoleAccessGuard, GalleryService, PublicGalleryService],
})
export class GalleryModule {}
