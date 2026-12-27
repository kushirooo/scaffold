import { EmailSendError } from '../email/email-sender.js';

/** Notifications waiting at most this long are still emailed (4.10). */
export const BRIDGE_WINDOW_MS = 24 * 60 * 60 * 1000;
export const BRIDGE_BATCH = 200;
export const SENDER_BATCH = 50;
/** Emails sent per `APP_TIMEZONE` day (4.10). */
export const DAILY_EMAIL_CAP = 400;
export const MAX_ATTEMPTS = 5;
/** Wait after attempt 1, 2, 3 and 4 (4.10). */
export const BACKOFF_MINUTES: readonly number[] = [1, 5, 30, 120];
/** A claimed row is hidden this long while it is being sent. */
export const CLAIM_LEASE_MS = 10 * 60 * 1000;
export const LAST_ERROR_LIMIT = 300;

export const SENT_RETENTION_DAYS = 30;
export const FAILED_RETENTION_DAYS = 90;
export const KEY_RETENTION_DAYS = 90;

/** 401, 403, 408 and 429 are worth another try; other 4xx are not (4.10). */
const RETRYABLE_CLIENT_STATUSES: ReadonlySet<number> = new Set([
  401, 403, 408, 429,
]);

export type FailureKind = 'permanent' | 'retry';

/**
 * A permanent failure is an `EmailSendError` with a 4xx status, except 401,
 * 403, 408 and 429, and except any failure to get an OAuth token (the
 * credentials or the token endpoint, not the message). Everything else, with
 * or without a status, is retried.
 */
export function classifySendFailure(error: unknown): FailureKind {
  if (!(error instanceof EmailSendError) || error.stage === 'token') {
    return 'retry';
  }
  const status = error.statusCode;
  if (
    status !== undefined &&
    status >= 400 &&
    status <= 499 &&
    !RETRYABLE_CLIENT_STATUSES.has(status)
  ) {
    return 'permanent';
  }
  return 'retry';
}

export type FailureOutcome =
  | { status: 'FAILED'; attempts: number }
  | { status: 'QUEUED'; attempts: number; nextAttemptAt: Date };

/** What a failed attempt does to a row. `previousAttempts` is before it. */
export function failureOutcome(
  error: unknown,
  previousAttempts: number,
  now: Date,
): FailureOutcome {
  const attempts = previousAttempts + 1;
  if (classifySendFailure(error) === 'permanent' || attempts >= MAX_ATTEMPTS) {
    return { status: 'FAILED', attempts };
  }
  const minutes = BACKOFF_MINUTES[attempts - 1] ?? BACKOFF_MINUTES.at(-1) ?? 1;
  return {
    status: 'QUEUED',
    attempts,
    nextAttemptAt: new Date(now.getTime() + minutes * 60_000),
  };
}

/** Email addresses and bearer tokens never go into `lastError`. */
function redact(text: string): string {
  return text
    .replace(/[^\s<>"',;]+@[^\s<>"',;]+/g, '[address]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [token]');
}

/** `<error name>: <provider message>`, cut to 300 characters (4.10). */
export function lastErrorOf(error: unknown): string {
  const name = error instanceof Error ? error.name : 'Error';
  const detail =
    error instanceof EmailSendError
      ? (error.providerMessage ?? error.message)
      : error instanceof Error
        ? error.message
        : '';
  const text = detail ? `${name}: ${redact(detail)}` : name;
  return Array.from(text).slice(0, LAST_ERROR_LIMIT).join('');
}
