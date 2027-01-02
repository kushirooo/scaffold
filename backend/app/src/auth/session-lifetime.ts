import type { ConfigService } from '@nestjs/config';
import { apiError } from '../common/api-error.js';

export function createSessionTiming(
  config: ConfigService,
  rememberMe: boolean,
) {
  const expiresIn = rememberMe
    ? config.getOrThrow<number>('REMEMBER_ME_DAYS') * 86_400
    : config.getOrThrow<number>('JWT_TTL_SECONDS');
  const lastActiveAt = new Date();
  const issuedAt = Math.floor(lastActiveAt.getTime() / 1000);
  return {
    expiresIn,
    issuedAt,
    fields: {
      rememberMe,
      lastActiveAt,
      expiresAt: new Date((issuedAt + expiresIn) * 1000),
    },
  };
}

export function sessionExpired() {
  return apiError(
    401,
    'SESSION_EXPIRED',
    'Your session has expired. Sign in again.',
  );
}
