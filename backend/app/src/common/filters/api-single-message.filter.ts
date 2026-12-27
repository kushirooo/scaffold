import {
  Catch,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Response } from 'express';
import { buildErrorBody } from '../error-body.js';

/**
 * Sprint 2 error filter: one `message` string plus `code`, per the Sprint 2
 * API contract §1.4. Apply it to a controller with `@UseFilters`. The global
 * envelope filter still covers guard errors outside the controller context.
 */
@Catch()
export class ApiSingleMessageFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiSingleMessageFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const body = buildErrorBody(exception, { flatten: true });

    if (body.statusCode >= 500) {
      this.logger.error(
        exception instanceof Error
          ? (exception.stack ?? exception.message)
          : String(exception),
      );
    }

    const response = host.switchToHttp().getResponse<Response>();
    // A public route may have marked the response cacheable before it failed.
    // An error must never be cached, or a restored item would stay a 404.
    response.removeHeader('Cache-Control');
    response.status(body.statusCode).json(body);
  }
}
