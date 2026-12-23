import {
  Controller,
  Get,
  HttpStatus,
  Param,
  Res,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { apiError } from '../common/api-error.js';
import { ApiSingleMessageFilter } from '../common/filters/api-single-message.filter.js';
import { ParseUuidPipe } from '../common/pipes/parse-uuid.pipe.js';
import { AttachmentAccessRegistry } from './attachment-access.registry.js';
import { AttachmentsService } from './attachments.service.js';
import { buildContentDisposition } from './file-name.js';

@Controller('attachments')
@UseGuards(JwtAuthGuard)
@UseFilters(ApiSingleMessageFilter)
export class AttachmentsController {
  constructor(
    private readonly attachments: AttachmentsService,
    private readonly access: AttachmentAccessRegistry,
  ) {}

  /** Sprint 3 contract 9.2. The record that owns the file decides access. */
  @Get(':attachmentId')
  async download(
    @CurrentUser() user: AuthenticatedUser,
    @Param('attachmentId', ParseUuidPipe) attachmentId: string,
    @Res() response: Response,
  ): Promise<void> {
    if (user.role === 'VIEWER') {
      throw apiError(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN_ROLE',
        'You do not have permission to do this.',
      );
    }

    const meta = await this.attachments.findMeta(attachmentId);
    if (!meta || !(await this.access.canAccess(user, meta))) {
      throw apiError(
        HttpStatus.NOT_FOUND,
        'NOT_FOUND',
        'The item was not found.',
      );
    }

    const content = await this.attachments.getContent(attachmentId);
    if (!content) {
      throw apiError(
        HttpStatus.NOT_FOUND,
        'NOT_FOUND',
        'The item was not found.',
      );
    }

    response
      .status(HttpStatus.OK)
      .setHeader('Content-Type', content.mimeType)
      .setHeader(
        'Content-Disposition',
        buildContentDisposition(content.fileName),
      )
      .setHeader('Cache-Control', 'private, no-store')
      .setHeader('X-Content-Type-Options', 'nosniff')
      .setHeader('Content-Security-Policy', "sandbox; default-src 'none'")
      .setHeader('Content-Length', String(content.data.length))
      .end(content.data);
  }
}
