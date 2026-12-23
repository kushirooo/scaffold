import { HttpException } from '@nestjs/common';
import { buildErrorBody } from '../common/error-body.js';
import {
  AI_RATE_LIMITED_MESSAGE,
  AI_RATE_MAX_TRACKED_KEYS,
  AiRateLimiter,
} from './ai-rate-limiter.js';

const HOUR = 60 * 60 * 1000;

describe('AiRateLimiter.consume', () => {
  it('allows up to the limit, then limits', () => {
    const limiter = new AiRateLimiter();
    for (let i = 0; i < 3; i += 1) {
      expect(limiter.consume('u1', 3, HOUR, 1000 + i)).toBe('allowed');
    }
    expect(limiter.consume('u1', 3, HOUR, 1010)).toBe('limited');
    expect(limiter.consume('u1', 3, HOUR, 1020)).toBe('limited');
  });

  it('counts each key on its own', () => {
    const limiter = new AiRateLimiter();
    expect(limiter.consume('a', 1, HOUR, 1)).toBe('allowed');
    expect(limiter.consume('a', 1, HOUR, 2)).toBe('limited');
    expect(limiter.consume('b', 1, HOUR, 3)).toBe('allowed');
  });

  it('slides: a hit frees up when it leaves the window', () => {
    const limiter = new AiRateLimiter();
    expect(limiter.consume('k', 2, 1000, 0)).toBe('allowed');
    expect(limiter.consume('k', 2, 1000, 400)).toBe('allowed');
    expect(limiter.consume('k', 2, 1000, 800)).toBe('limited');
    // The hit at 0 has left the window at 1000; the hit at 400 has not.
    expect(limiter.consume('k', 2, 1000, 1000)).toBe('allowed');
    expect(limiter.consume('k', 2, 1000, 1001)).toBe('limited');
  });

  it('adds no hit when it limits, so the window still ends on time', () => {
    const limiter = new AiRateLimiter();
    limiter.consume('k', 1, 1000, 0);
    for (let at = 100; at < 900; at += 100) {
      expect(limiter.consume('k', 1, 1000, at)).toBe('limited');
    }
    expect(limiter.consume('k', 1, 1000, 1000)).toBe('allowed');
  });

  it('allows nothing when the limit is zero', () => {
    expect(new AiRateLimiter().consume('k', 0, HOUR, 1)).toBe('limited');
  });

  it('sweeps expired keys', () => {
    const limiter = new AiRateLimiter();
    for (let i = 0; i < 50; i += 1) {
      limiter.consume(`key-${i}`, 5, 1000, 0);
    }
    expect(limiter.trackedKeyCount).toBe(50);

    // A later call after the window and the sweep interval drops them all.
    limiter.consume('fresh', 5, 1000, 120_000);
    expect(limiter.trackedKeyCount).toBe(1);
  });

  it('caps the number of tracked keys and evicts the oldest first', () => {
    const limiter = new AiRateLimiter();
    for (let i = 0; i < AI_RATE_MAX_TRACKED_KEYS + 25; i += 1) {
      limiter.consume(`key-${i}`, 5, HOUR, i);
    }
    expect(limiter.trackedKeyCount).toBe(AI_RATE_MAX_TRACKED_KEYS);

    // key-0 was evicted, so it starts fresh; a recent key keeps its hits.
    for (let i = 0; i < 5; i += 1) {
      limiter.consume('key-0', 5, HOUR, 50_000 + i);
    }
    expect(limiter.consume('key-0', 5, HOUR, 50_010)).toBe('limited');
  });

  it('uses the real clock by default', () => {
    const limiter = new AiRateLimiter();
    expect(limiter.consume('now', 1, HOUR)).toBe('allowed');
    expect(limiter.consume('now', 1, HOUR)).toBe('limited');
  });
});

describe('AiRateLimiter.assertAllowed', () => {
  it('does nothing while allowed', () => {
    const limiter = new AiRateLimiter();
    expect(() => limiter.assertAllowed('k', 1, HOUR, 1)).not.toThrow();
  });

  it('throws 429 AI_RATE_LIMITED with the contract message when limited', () => {
    const limiter = new AiRateLimiter();
    limiter.assertAllowed('k', 1, HOUR, 1);

    let thrown: unknown;
    try {
      limiter.assertAllowed('k', 1, HOUR, 2);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(HttpException);
    expect((thrown as HttpException).getStatus()).toBe(429);
    expect(buildErrorBody(thrown, { flatten: true })).toMatchObject({
      statusCode: 429,
      code: 'AI_RATE_LIMITED',
      message: 'Too many AI requests. Try again later.',
    });
    expect(AI_RATE_LIMITED_MESSAGE).toBe(
      'Too many AI requests. Try again later.',
    );
  });
});
