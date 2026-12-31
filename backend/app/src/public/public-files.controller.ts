import {
  Controller,
  Get,
  Headers,
  Param,
  Res,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { buildContentDisposition } from '../attachments/file-name.js';
import { apiError } from '../common/api-error.js';
import { ApiSingleMessageFilter } from '../common/filters/api-single-message.filter.js';
import { ParseUuidPipe } from '../common/pipes/parse-uuid.pipe.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { setPublicCache } from './public-cache.js';
import { PublicFileAccessRegistry } from './public-file-access.registry.js';
import { PublicRateLimitGuard } from './public-rate-limit.guard.js';

@Controller('public/files')
@UseGuards(PublicRateLimitGuard)
@UseFilters(ApiSingleMessageFilter)
export class PublicFilesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: PublicFileAccessRegistry,
  ) {}

  @Get(':attachmentId')
  async download(
    @Param('attachmentId', ParseUuidPipe) id: string,
    @Headers('if-none-match') ifNoneMatch: string | undefined,
    @Res() response: Response,
  ): Promise<void> {
    // Apply the visibility predicate in the same query that reads the bytes.
    const file = await this.prisma.attachment.findFirst({
      where: this.access.where(id),
      select: { data: true, sha256: true, mimeType: true, fileName: true },
    });
    if (!file) throw apiError(404, 'NOT_FOUND', 'The item was not found.');
    const etag = `"${file.sha256}"`;
    const disposition = buildContentDisposition(file.fileName);
    setPublicCache(response, 86400);
    response
      .setHeader('ETag', etag)
      .setHeader('X-Content-Type-Options', 'nosniff')
      .setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
    const matches = ifNoneMatch?.split(',').some((value) => {
      const tag = value.trim();
      return tag === '*' || tag.replace(/^W\//, '') === etag;
    });
    if (matches) {
      response.status(304).end();
      return;
    }

    response
      .status(200)
      .setHeader('Content-Type', file.mimeType)
      .setHeader(
        'Content-Disposition',
        file.mimeType === 'application/pdf'
          ? disposition.replace(/^inline/, 'attachment')
          : disposition,
      )
      .setHeader('Content-Length', String(file.data.length))
      .end(file.data);
  }
}
