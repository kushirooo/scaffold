import {
  HttpStatus,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { apiError } from '../common/api-error.js';
import { PUBLIC_RATE_WINDOW_MS, PublicRateLimiter } from './public-rate-limiter.js';

export const RATE_LIMITED_MESSAGE =
  'Too many requests. Try again in a minute.';

/**
 * Put this on every public route (Sprint 4 contract §9.1). It never reads the
 * cookie. `req.ip` is the client address because `trust proxy` is 1.
 */
@Injectable()
export class PublicRateLimitGuard implements CanActivate {
  constructor(private readonly limiter: PublicRateLimiter) {}

  canActivate(context: ExecutionContext): boolean {
    const http = context.switchToHttp();
    const address = http.getRequest<Request>().ip ?? 'unknown';

    if (this.limiter.record(address) === 'limited') {
      http
        .getResponse<Response>()
        .setHeader('Retry-After', String(PUBLIC_RATE_WINDOW_MS / 1000));
      throw apiError(
        HttpStatus.TOO_MANY_REQUESTS,
        'RATE_LIMITED',
        RATE_LIMITED_MESSAGE,
      );
    }
    return true;
  }
}
