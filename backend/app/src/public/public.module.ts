import { Module } from '@nestjs/common';
import { PublicFileAccessRegistry } from './public-file-access.registry.js';
import { PublicRateLimitGuard } from './public-rate-limit.guard.js';
import { PublicRateLimiter } from './public-rate-limiter.js';

/**
 * Shared pieces of the public routes (Sprint 4). Every story with a public
 * route imports this module, so all of them count against one limiter.
 */
@Module({
  providers: [PublicRateLimiter, PublicRateLimitGuard, PublicFileAccessRegistry],
  exports: [PublicRateLimiter, PublicRateLimitGuard, PublicFileAccessRegistry],
})
export class PublicModule {}
