import { Injectable } from '@nestjs/common';
import { apiError } from '../common/api-error.js';

/** Hard cap on tracked keys, so a flood of distinct keys cannot grow the map. */
export const AI_RATE_MAX_TRACKED_KEYS = 10_000;
/** How often expired buckets are swept. */
const SWEEP_INTERVAL_MS = 60_000;

export type AiRateDecision = 'allowed' | 'limited';

export const AI_RATE_LIMITED_MESSAGE = 'Too many AI requests. Try again later.';

interface Bucket {
  hits: number[];
  windowMs: number;
}

/**
 * In-memory sliding window, designed like `ForgotPasswordRateLimiter`
 * (Sprint 3 §5.7). `consume` is synchronous, so concurrent requests cannot
 * slip past the limit. State is per process; it resets on restart.
 *
 * Example (assistant, 30 questions per user per hour):
 *   limiter.assertAllowed(`assistant:${user.id}`, 30, 60 * 60 * 1000);
 */
@Injectable()
export class AiRateLimiter {
  private readonly buckets = new Map<string, Bucket>();
  private nextSweepAt = 0;

  /**
   * Records one use of `key` and says whether it may go ahead. A limited
   * attempt adds no hit, so the window keeps ending when it would have.
   */
  consume(
    key: string,
    limit: number,
    windowMs: number,
    now: number = Date.now(),
  ): AiRateDecision {
    this.sweepExpired(now);

    const hits = (this.buckets.get(key)?.hits ?? []).filter(
      (at) => now - at < windowMs,
    );

    if (hits.length >= limit) {
      this.touch(key, { hits, windowMs });
      return 'limited';
    }

    hits.push(now);
    this.touch(key, { hits, windowMs });
    this.evictOverflow();
    return 'allowed';
  }

  /** Like `consume`, but throws 429 `AI_RATE_LIMITED` when the key is limited. */
  assertAllowed(
    key: string,
    limit: number,
    windowMs: number,
    now: number = Date.now(),
  ): void {
    if (this.consume(key, limit, windowMs, now) === 'limited') {
      throw apiError(429, 'AI_RATE_LIMITED', AI_RATE_LIMITED_MESSAGE);
    }
  }

  /** Number of tracked keys; bounded by the cap above. */
  get trackedKeyCount(): number {
    return this.buckets.size;
  }

  private touch(key: string, bucket: Bucket): void {
    // Delete + set keeps Map order equal to recency, so the oldest is first.
    this.buckets.delete(key);
    this.buckets.set(key, bucket);
  }

  private sweepExpired(now: number): void {
    if (now < this.nextSweepAt) return;

    for (const [key, bucket] of this.buckets) {
      const fresh = bucket.hits.filter((at) => now - at < bucket.windowMs);
      if (fresh.length === 0) {
        this.buckets.delete(key);
      } else if (fresh.length !== bucket.hits.length) {
        this.buckets.set(key, { ...bucket, hits: fresh });
      }
    }

    this.nextSweepAt = now + SWEEP_INTERVAL_MS;
  }

  private evictOverflow(): void {
    while (this.buckets.size > AI_RATE_MAX_TRACKED_KEYS) {
      const oldest = this.buckets.keys().next().value;
      if (typeof oldest !== 'string') return;
      this.buckets.delete(oldest);
    }
  }
}
