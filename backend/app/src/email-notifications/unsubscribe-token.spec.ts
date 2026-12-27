import { createHmac } from 'node:crypto';
import {
  MAX_TOKEN_LENGTH,
  maskEmail,
  signUnsubscribeToken,
  verifyUnsubscribeToken,
} from './unsubscribe-token.js';

const SECRET = 'unit-test-secret-at-least-32-characters-long';
const USER_ID = '8a1f0c8e-6f6a-4d3f-9a5e-2f7c1b4d9e01';

function b64(value: string | Buffer): string {
  return Buffer.from(value).toString('base64url');
}

/** A correctly signed token for any payload, to test the checks after the signature. */
function signedFor(payload: unknown): string {
  const body = b64(JSON.stringify(payload));
  const key = createHmac('sha256', SECRET)
    .update('mars-unsubscribe-v1')
    .digest();
  const signature = createHmac('sha256', key).update(body).digest();
  return `${body}.${b64(signature)}`;
}

describe('unsubscribe tokens (contract 4.11)', () => {
  it('signs `<payload>.<signature>` the way the contract says', () => {
    const token = signUnsubscribeToken(SECRET, USER_ID, 'DEADLINE_APPROACHING');
    const [payload, signature] = token.split('.');

    expect(JSON.parse(Buffer.from(payload, 'base64url').toString())).toEqual({
      u: USER_ID,
      t: 'DEADLINE_APPROACHING',
    });
    const key = createHmac('sha256', SECRET)
      .update('mars-unsubscribe-v1')
      .digest();
    expect(signature).toBe(
      createHmac('sha256', key).update(payload).digest('base64url'),
    );
    expect(token).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  });

  it('verifies a token and returns the user and topic', () => {
    const token = signUnsubscribeToken(SECRET, USER_ID, 'ANNOUNCEMENT');
    expect(verifyUnsubscribeToken(SECRET, token)).toEqual({
      userId: USER_ID,
      topic: 'ANNOUNCEMENT',
    });
  });

  it('refuses a tampered payload or signature', () => {
    const token = signUnsubscribeToken(SECRET, USER_ID, 'ANNOUNCEMENT');
    const [payload, signature] = token.split('.');
    const otherPayload = b64(JSON.stringify({ u: USER_ID, t: 'BUDGET_ALERT' }));

    expect(
      verifyUnsubscribeToken(SECRET, `${otherPayload}.${signature}`),
    ).toBeNull();
    expect(
      verifyUnsubscribeToken(SECRET, `${payload}.${signature.slice(0, -2)}AA`),
    ).toBeNull();
    expect(verifyUnsubscribeToken(SECRET, `${payload}.`)).toBeNull();
    // Another secret makes every old link invalid.
    expect(
      verifyUnsubscribeToken('another-secret-of-32-characters-or-more!', token),
    ).toBeNull();
  });

  it.each([
    ['undefined', undefined],
    ['null', null],
    ['a number', 12],
    ['an array', ['a.b']],
    ['an object', { token: 'a.b' }],
    ['an empty string', ''],
    ['no dot', 'abcdef'],
    ['two dots', 'a.b.c'],
    ['bad characters', 'abc$.def%'],
    ['spaces', 'abc .def'],
    ['a different encoding', 'abc+/=.def'],
  ])('answers null, never an exception, for %s', (_name, value) => {
    expect(verifyUnsubscribeToken(SECRET, value)).toBeNull();
  });

  it('refuses a token that is too long without hashing it', () => {
    const long = `${'a'.repeat(MAX_TOKEN_LENGTH)}.${'b'.repeat(10)}`;
    expect(verifyUnsubscribeToken(SECRET, long)).toBeNull();
  });

  it('refuses a validly signed payload that is not a user and a topic', () => {
    expect(
      verifyUnsubscribeToken(SECRET, signedFor({ u: USER_ID, t: 'NOPE' })),
    ).toBeNull();
    expect(
      verifyUnsubscribeToken(
        SECRET,
        signedFor({ u: 'not-a-uuid', t: 'ANNOUNCEMENT' }),
      ),
    ).toBeNull();
    expect(
      verifyUnsubscribeToken(SECRET, signedFor({ u: 5, t: 'ANNOUNCEMENT' })),
    ).toBeNull();
    expect(verifyUnsubscribeToken(SECRET, signedFor(['x']))).toBeNull();
    expect(verifyUnsubscribeToken(SECRET, signedFor(null))).toBeNull();
    expect(verifyUnsubscribeToken(SECRET, signedFor('text'))).toBeNull();
    // Valid signature over bytes that are not JSON.
    const notJson = b64('not json');
    const key = createHmac('sha256', SECRET)
      .update('mars-unsubscribe-v1')
      .digest();
    const signature = createHmac('sha256', key)
      .update(notJson)
      .digest('base64url');
    expect(
      verifyUnsubscribeToken(SECRET, `${notJson}.${signature}`),
    ).toBeNull();
  });
});

describe('maskEmail', () => {
  it('keeps the first character and the domain', () => {
    expect(maskEmail('hakim@rafconsult.test')).toBe('h***@rafconsult.test');
    expect(maskEmail('a@gmail.com')).toBe('a***@gmail.com');
  });

  it('never returns the address when it has no local part', () => {
    expect(maskEmail('@gmail.com')).toBe('***');
    expect(maskEmail('nonsense')).toBe('***');
  });
});
