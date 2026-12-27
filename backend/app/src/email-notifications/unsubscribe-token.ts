import { createHmac, timingSafeEqual } from 'node:crypto';
import { isUUID } from 'class-validator';
import type { EmailTopic } from '../generated/prisma/client.js';
import { isEmailTopic } from './email-topics.js';

/** Context string of the signing key (contract 4.11). */
const KEY_CONTEXT = 'mars-unsubscribe-v1';

/** A real token is about 150 characters; anything longer is refused early. */
export const MAX_TOKEN_LENGTH = 512;

const TOKEN_SHAPE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

export interface UnsubscribeTokenPayload {
  userId: string;
  topic: EmailTopic;
}

function signingKey(secret: string): Buffer {
  return createHmac('sha256', secret).update(KEY_CONTEXT).digest();
}

function sign(secret: string, payload: string): Buffer {
  return createHmac('sha256', signingKey(secret)).update(payload).digest();
}

/** `<payload>.<signature>`; both parts are base64url (contract 4.11). */
export function signUnsubscribeToken(
  secret: string,
  userId: string,
  topic: EmailTopic,
): string {
  const payload = Buffer.from(
    JSON.stringify({ u: userId, t: topic }),
    'utf8',
  ).toString('base64url');
  return `${payload}.${sign(secret, payload).toString('base64url')}`;
}

/**
 * Checks shape, signature (constant-time) and payload. Any failure, for any
 * input type, returns null: the caller answers 400 and never sees a throw.
 * The user is looked up by the caller.
 */
export function verifyUnsubscribeToken(
  secret: string,
  token: unknown,
): UnsubscribeTokenPayload | null {
  if (
    typeof token !== 'string' ||
    token.length > MAX_TOKEN_LENGTH ||
    !TOKEN_SHAPE.test(token)
  ) {
    return null;
  }
  const [payload, signature] = token.split('.');
  const expected = sign(secret, payload);
  const given = Buffer.from(signature, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) {
    return null;
  }
  const { u, t } = parsed as { u?: unknown; t?: unknown };
  if (typeof u !== 'string' || !isUUID(u) || !isEmailTopic(t)) {
    return null;
  }
  return { userId: u, topic: t };
}

/** `a***@gmail.com`: the first character, `***`, then `@` and the domain. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at < 1) {
    return '***';
  }
  return `${Array.from(email)[0]}***${email.slice(at)}`;
}
