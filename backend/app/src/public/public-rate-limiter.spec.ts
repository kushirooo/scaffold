import {
  PUBLIC_RATE_LIMIT,
  PUBLIC_RATE_MAX_TRACKED,
  PUBLIC_RATE_WINDOW_MS,
  PublicRateLimiter,
} from './public-rate-limiter.js';

describe('PublicRateLimiter', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-01-10T02:00:00.000Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('allows 120 requests a minute and refuses the 121st', () => {
    const limiter = new PublicRateLimiter();
    for (let index = 0; index < PUBLIC_RATE_LIMIT; index += 1) {
      expect(limiter.record('1.1.1.1')).toBe('allowed');
    }
    expect(limiter.record('1.1.1.1')).toBe('limited');
    expect(limiter.record('2.2.2.2')).toBe('allowed');
  });

  it('slides: old requests free their place, refused ones never count', () => {
    const limiter = new PublicRateLimiter();
    limiter.record('1.1.1.1');
    vi.advanceTimersByTime(PUBLIC_RATE_WINDOW_MS / 2);
    for (let index = 1; index < PUBLIC_RATE_LIMIT; index += 1) {
      limiter.record('1.1.1.1');
    }
    expect(limiter.record('1.1.1.1')).toBe('limited');

    // Only the first request has left the window.
    vi.advanceTimersByTime(PUBLIC_RATE_WINDOW_MS / 2);
    expect(limiter.record('1.1.1.1')).toBe('allowed');
    expect(limiter.record('1.1.1.1')).toBe('limited');
  });

  it('forgets idle addresses', () => {
    const limiter = new PublicRateLimiter();
    limiter.record('1.1.1.1');
    vi.advanceTimersByTime(PUBLIC_RATE_WINDOW_MS);
    limiter.record('2.2.2.2');
    expect(limiter.trackedCount).toBe(1);
  });

  it('never tracks more than the cap and evicts the oldest first', () => {
    const limiter = new PublicRateLimiter();
    for (let index = 0; index < PUBLIC_RATE_LIMIT; index += 1) {
      limiter.record('oldest');
    }
    for (let index = 0; index < PUBLIC_RATE_MAX_TRACKED; index += 1) {
      limiter.record(`address-${index}`);
    }
    expect(limiter.trackedCount).toBe(PUBLIC_RATE_MAX_TRACKED);
    expect(limiter.record('oldest')).toBe('allowed');
  });
});
