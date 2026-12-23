import { createHmac } from 'node:crypto';

/** `user_id` sent for jobs and every feature that is not the assistant. */
export const SYSTEM_AI_USER_ID = 'mars-system';

/**
 * The `user_id` sent to the provider: the first 32 hex characters of
 * HMAC-SHA256 of the user ID, keyed with `JWT_SECRET` (G11). With no user it is
 * `mars-system`. Never an email or a raw user ID.
 */
export function hashUserId(secret: string, userId?: string | null): string {
  if (!userId) {
    return SYSTEM_AI_USER_ID;
  }
  return createHmac('sha256', secret).update(userId).digest('hex').slice(0, 32);
}
