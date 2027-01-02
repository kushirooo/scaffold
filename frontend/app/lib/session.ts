import type { SessionStatus } from '@/types/session';

export const SESSION_STORAGE_ACTIVITY_KEY = 'mars:last-activity';
export const SESSION_STORAGE_EXTEND_KEY = 'mars:last-session-extend';
export const SESSION_BROADCAST_CHANNEL = 'mars-session';
export const SESSION_EXPIRED_EVENT = 'mars:session-expired';
export const SESSION_LOGOUT_EVENT = 'mars:session-logout';
export const ACTIVITY_THROTTLE_MS = 60_000; // 1 minute (contract §13.5)

export const SESSION_TEXT = {
  warningTitle: 'Your session will expire in 5 minutes',
  warningBody: (idleMinutes: number) =>
    `You haven't used MARS for a while. To keep your account safe, you will be signed out after ${idleMinutes} minutes without activity.`,
  countdown: (formatted: string) => `Signing out in ${formatted}`,
  stayLoggedIn: 'Stay logged in',
  logOut: 'Log out',
  expiredNotice:
    'Your session expired, so you were signed out. Sign in again to continue.',
  rememberMeLabel: 'Remember me for 7 days',
} as const;

/**
 * Computes the server-minus-client clock offset in ms so a wrong browser clock
 * does not skew the warning or expiry timer (contract §13.5).
 */
export function computeServerClockOffsetMs(
  serverTimeIso: string,
  clientNowMs: number
): number {
  const serverMs = new Date(serverTimeIso).getTime();
  if (Number.isNaN(serverMs)) return 0;
  return serverMs - clientNowMs;
}

/**
 * Returns the effective expiry timestamp (ms) for a session:
 * whichever comes first between `idleExpiresAt` and `expiresAt` (contract §4.7).
 * Remember-me sessions have `idleExpiresAt = null`, so only `expiresAt` applies.
 */
export function getEffectiveExpiryMs(session: SessionStatus): number {
  const maxMs = new Date(session.expiresAt).getTime();
  if (session.rememberMe || !session.idleExpiresAt) {
    return maxMs;
  }
  const idleMs = new Date(session.idleExpiresAt).getTime();
  return Math.min(idleMs, maxMs);
}

/**
 * Returns remaining milliseconds until the session expires, corrected for server clock skew.
 */
export function getRemainingMs(
  session: SessionStatus,
  clientNowMs: number,
  serverOffsetMs = 0
): number {
  const effectiveServerNow = clientNowMs + serverOffsetMs;
  return Math.max(0, getEffectiveExpiryMs(session) - effectiveServerNow);
}

/**
 * Returns true when the warning modal should be displayed.
 * Remember-me sessions never show the inactivity warning (contract §13.5).
 */
export function shouldShowWarning(
  session: SessionStatus,
  remainingMs: number
): boolean {
  if (session.rememberMe || !session.idleExpiresAt) return false;
  return remainingMs > 0 && remainingMs <= session.warningSeconds * 1000;
}

/**
 * Formats a millisecond countdown as `m:ss` (e.g. `4:59`, `0:05`).
 */
export function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Builds the login redirect URL with `reason=expired` and the current path.
 */
export function buildExpiredLoginUrl(currentPath: string): string {
  const safePath =
    currentPath.startsWith('/') && !currentPath.startsWith('//')
      ? currentPath
      : '/';
  const params = new URLSearchParams({
    reason: 'expired',
    next: safePath,
  });
  return `/login?${params.toString()}`;
}
