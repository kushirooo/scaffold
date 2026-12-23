import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { AttachmentAccessRegistry } from './attachment-access.registry.js';
import { AttachmentsController } from './attachments.controller.js';
import { AttachmentsService } from './attachments.service.js';

/**
 * Shared upload store (Sprint 3 contract 9.2, 9.3). Feature modules import
 * this module to store files and to register their access check.
 */
@Module({
  imports: [AuthModule],
  controllers: [AttachmentsController],
  providers: [AttachmentsService, AttachmentAccessRegistry],
  exports: [AttachmentsService, AttachmentAccessRegistry],
})
export class AttachmentsModule {}
