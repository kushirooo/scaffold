import test from 'node:test';
import assert from 'node:assert/strict';
import { apiRequest } from './api.ts';
import {
  SESSION_EXPIRED_EVENT,
  SESSION_TEXT,
  buildExpiredLoginUrl,
  computeServerClockOffsetMs,
  formatCountdown,
  getEffectiveExpiryMs,
  getRemainingMs,
  shouldShowWarning,
} from './session.ts';

const baseSession = {
  rememberMe: false,
  idleTimeoutSeconds: 1800,
  warningSeconds: 300,
  lastActiveAt: '2027-01-10T02:00:00.000Z',
  idleExpiresAt: '2027-01-10T02:30:00.000Z',
  expiresAt: '2027-01-10T14:00:00.000Z',
  serverTime: '2027-01-10T02:20:00.000Z',
};

test('the shared API client signals session expiry only for the contract error', async (t) => {
  const window = new EventTarget();
  const previousWindow = globalThis.window;
  globalThis.window = window;
  t.after(() => {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  });

  let expiredEvents = 0;
  window.addEventListener(SESSION_EXPIRED_EVENT, () => expiredEvents++);
  const responses = [
    { status: 401, code: 'UNAUTHENTICATED' },
    { status: 403, code: 'SESSION_EXPIRED' },
    { status: 401, code: 'SESSION_EXPIRED' },
  ];
  t.mock.method(globalThis, 'fetch', async () => {
    const { status, code } = responses.shift();
    return Response.json({ code }, { status });
  });

  await assert.rejects(apiRequest('/projects'), { code: 'UNAUTHENTICATED' });
  await assert.rejects(apiRequest('/projects'), { status: 403 });
  assert.equal(expiredEvents, 0);
  await assert.rejects(apiRequest('/projects'), { code: 'SESSION_EXPIRED' });
  assert.equal(expiredEvents, 1);
});

test('texts match Sprint 4 API contract §17.5', () => {
  assert.equal(
    SESSION_TEXT.warningTitle,
    'Your session will expire in 5 minutes'
  );
  assert.equal(SESSION_TEXT.stayLoggedIn, 'Stay logged in');
  assert.equal(SESSION_TEXT.logOut, 'Log out');
  assert.equal(SESSION_TEXT.rememberMeLabel, 'Remember me for 7 days');
  assert.equal(
    SESSION_TEXT.expiredNotice,
    'Your session expired, so you were signed out. Sign in again to continue.'
  );
});

test('computeServerClockOffsetMs handles skew in both directions', () => {
  const serverMs = new Date('2027-01-10T02:20:00.000Z').getTime();
  assert.equal(
    computeServerClockOffsetMs('2027-01-10T02:20:00.000Z', serverMs - 5000),
    5000
  );
  assert.equal(
    computeServerClockOffsetMs('2027-01-10T02:20:00.000Z', serverMs + 3000),
    -3000
  );
});

test('getEffectiveExpiryMs picks the earlier of idleExpiresAt and expiresAt', () => {
  assert.equal(
    getEffectiveExpiryMs(baseSession),
    new Date(baseSession.idleExpiresAt).getTime()
  );

  const rememberSession = {
    ...baseSession,
    rememberMe: true,
    idleTimeoutSeconds: null,
    idleExpiresAt: null,
  };
  assert.equal(
    getEffectiveExpiryMs(rememberSession),
    new Date(rememberSession.expiresAt).getTime()
  );
});

test('shouldShowWarning opens only within warningSeconds for normal sessions', () => {
  assert.equal(shouldShowWarning(baseSession, 301_000), false);
  assert.equal(shouldShowWarning(baseSession, 300_000), true);
  assert.equal(shouldShowWarning(baseSession, 1_000), true);
  assert.equal(shouldShowWarning(baseSession, 0), false);

  const rememberSession = {
    ...baseSession,
    rememberMe: true,
    idleTimeoutSeconds: null,
    idleExpiresAt: null,
  };
  assert.equal(shouldShowWarning(rememberSession, 60_000), false);
});

test('getRemainingMs applies server clock offset', () => {
  const clientNow = new Date('2027-01-10T02:25:00.000Z').getTime();
  assert.equal(getRemainingMs(baseSession, clientNow, 0), 300_000);
  // Server is 60s ahead of client
  assert.equal(getRemainingMs(baseSession, clientNow, 60_000), 240_000);
});

test('formatCountdown formats m:ss cleanly', () => {
  assert.equal(formatCountdown(300_000), '5:00');
  assert.equal(formatCountdown(299_000), '4:59');
  assert.equal(formatCountdown(5_000), '0:05');
  assert.equal(formatCountdown(0), '0:00');
  assert.equal(formatCountdown(-1000), '0:00');
});

test('buildExpiredLoginUrl encodes reason and safe next path', () => {
  assert.equal(
    buildExpiredLoginUrl('/projects/123?tab=public'),
    '/login?reason=expired&next=%2Fprojects%2F123%3Ftab%3Dpublic'
  );
  assert.equal(
    buildExpiredLoginUrl('//evil.com'),
    '/login?reason=expired&next=%2F'
  );
});
