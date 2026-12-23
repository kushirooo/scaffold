import { createHmac } from 'node:crypto';
import { hashUserId, SYSTEM_AI_USER_ID } from './hash-user-id.js';

const SECRET = 'unit-test-jwt-secret-with-at-least-32-chars';

describe('hashUserId', () => {
  it('is the first 32 hex characters of HMAC-SHA256 keyed with the secret', () => {
    const expected = createHmac('sha256', SECRET)
      .update('user-1')
      .digest('hex')
      .slice(0, 32);

    expect(hashUserId(SECRET, 'user-1')).toBe(expected);
    expect(expected).toHaveLength(32);
  });

  it('is stable for one user and different for another', () => {
    expect(hashUserId(SECRET, 'user-1')).toBe(hashUserId(SECRET, 'user-1'));
    expect(hashUserId(SECRET, 'user-1')).not.toBe(hashUserId(SECRET, 'user-2'));
  });

  it('does not contain the user id', () => {
    expect(hashUserId(SECRET, 'user-1')).not.toContain('user');
  });

  it('is mars-system when there is no user', () => {
    expect(SYSTEM_AI_USER_ID).toBe('mars-system');
    expect(hashUserId(SECRET)).toBe('mars-system');
    expect(hashUserId(SECRET, null)).toBe('mars-system');
    expect(hashUserId(SECRET, undefined)).toBe('mars-system');
  });
});
