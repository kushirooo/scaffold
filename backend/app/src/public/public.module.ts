import { Module } from '@nestjs/common';
import { PublicRateLimitGuard } from './public-rate-limit.guard.js';
import { PublicRateLimiter } from './public-rate-limiter.js';

/**
 * Shared pieces of the public routes (Sprint 4). Every story with a public
 * route imports this module, so all of them count against one limiter.
 */
@Module({
  providers: [PublicRateLimiter, PublicRateLimitGuard],
  exports: [PublicRateLimiter, PublicRateLimitGuard],
})
export class PublicModule {}
