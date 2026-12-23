import {
  BadRequestException,
  HttpStatus,
  Injectable,
  PayloadTooLargeException,
  type CallHandler,
  type ExecutionContext,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Observable } from 'rxjs';
import { apiError } from '../common/api-error.js';
import {
  FILE_TOO_LARGE_MESSAGE,
  MAX_ATTACHMENT_BYTES,
  UPLOAD_SHAPE_MESSAGE,
} from './attachment.types.js';

/**
 * No `storage` or `dest` is set, so multer keeps the file in memory
 * (`req.file.buffer`). Nothing is written to disk. `defParamCharset` makes
 * multer read the file name as UTF-8 (its default, latin1, garbles names such
 * as "收据.jpg").
 */
const SingleFileInterceptor = FileInterceptor('file', {
  defParamCharset: 'utf8',
  limits: {
    fileSize: MAX_ATTACHMENT_BYTES,
    files: 1,
    fields: 10,
    fieldSize: 10_000,
    parts: 12,
  },
});

/**
 * Receives one multipart file in the field `file` (max 5 MB, kept in memory).
 * Maps multer's "File too large" to 413 `FILE_TOO_LARGE`, and every other
 * multer 400 (a second file, a field not named `file`, a malformed body) to
 * 400 `VALIDATION_FAILED`. Apply it with
 * `@UseInterceptors(AttachmentUploadInterceptor)` and read the file with
 * `@UploadedFile() file: UploadedFile | undefined`.
 */
@Injectable()
export class AttachmentUploadInterceptor extends SingleFileInterceptor {
  override async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    try {
      return await super.intercept(context, next);
    } catch (error) {
      if (error instanceof PayloadTooLargeException) {
        throw apiError(
          HttpStatus.PAYLOAD_TOO_LARGE,
          'FILE_TOO_LARGE',
          FILE_TOO_LARGE_MESSAGE,
        );
      }
      if (error instanceof BadRequestException) {
        throw apiError(
          HttpStatus.BAD_REQUEST,
          'VALIDATION_FAILED',
          UPLOAD_SHAPE_MESSAGE,
        );
      }
      throw error;
    }
  }
}
