import { isUUID } from 'class-validator';
import { USER_ROLES } from '../users/user.types.js';
import {
  ACCESS_TOKEN_COOKIE,
  type AccessTokenPayload,
  type AuthenticatedRequest,
} from './auth.types.js';

/** Read only the httpOnly cookie used by the regular authentication guard. */
export function extractAccessToken(
  request: AuthenticatedRequest,
): string | null {
  const cookies: Record<string, unknown> | undefined = request.cookies;
  const token = cookies?.[ACCESS_TOKEN_COOKIE];
  return typeof token === 'string' && token.length > 0 ? token : null;
}

export function isAccessTokenPayload(
  value: unknown,
): value is AccessTokenPayload {
  if (typeof value !== 'object' || value === null) return false;
  const payload = value as Partial<AccessTokenPayload>;
  return (
    typeof payload.sub === 'string' &&
    isUUID(payload.sub) &&
    typeof payload.sid === 'string' &&
    isUUID(payload.sid) &&
    Number.isInteger(payload.tv) &&
    typeof payload.email === 'string' &&
    typeof payload.role === 'string' &&
    (USER_ROLES as readonly string[]).includes(payload.role)
  );
}
