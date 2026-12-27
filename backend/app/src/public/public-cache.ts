import type { Response } from 'express';

/** Lifetime of public JSON (Sprint 4 contract §1.1). */
export const PUBLIC_JSON_MAX_AGE_SECONDS = 60;

/**
 * Marks a public response as cacheable. `ApiSingleMessageFilter` removes the
 * header again when the route fails, so an error is never cached.
 */
export function setPublicCache(
  response: Pick<Response, 'setHeader'>,
  seconds: number = PUBLIC_JSON_MAX_AGE_SECONDS,
): void {
  response.setHeader('Cache-Control', `public, max-age=${seconds}`);
}
