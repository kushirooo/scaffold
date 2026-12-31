import { Injectable } from '@nestjs/common';

/** Requests allowed per client address in one window, across all public routes. */
export const PUBLIC_RATE_LIMIT = 120;

/** Sliding-window length: 60 seconds. */
export const PUBLIC_RATE_WINDOW_MS = 60 * 1000;

/** Hard cap on tracked addresses; the oldest is evicted first. */
export const PUBLIC_RATE_MAX_TRACKED = 10_000;

export type PublicRateLimitDecision = 'allowed' | 'limited';

/**
 * In-memory sliding-window limiter for the public routes (Sprint 4 contract
 * §9.1), keyed by client address. Same design as `ForgotPasswordRateLimiter`:
 * `record` is synchronous, so concurrent requests cannot exceed the limit, and
 * the state is per instance.
 */
@Injectable()
export class PublicRateLimiter {
  private readonly buckets = new Map<string, number[]>();
  private nextSweepAt = 0;

  /** Records a request. An over-limit request is refused and adds no hit. */
  record(address: string): PublicRateLimitDecision {
    const now = Date.now();
    this.sweepExpired(now);

    const hits = (this.buckets.get(address) ?? []).filter(
      (at) => now - at < PUBLIC_RATE_WINDOW_MS,
    );
    const limited = hits.length >= PUBLIC_RATE_LIMIT;
    if (!limited) {
      hits.push(now);
    }

    // Delete + set keeps Map insertion order equal to recency.
    this.buckets.delete(address);
    this.buckets.set(address, hits);
    this.evictOverflow();
    return limited ? 'limited' : 'allowed';
  }

  /** Number of tracked addresses; bounded by the cap above. */
  get trackedCount(): number {
    return this.buckets.size;
  }

  /** Drops addresses with no hit in the window; at most once per window. */
  private sweepExpired(now: number): void {
    if (now < this.nextSweepAt) {
      return;
    }
    for (const [address, hits] of this.buckets) {
      const latest = hits.at(-1);
      if (latest === undefined || now - latest >= PUBLIC_RATE_WINDOW_MS) {
        this.buckets.delete(address);
      }
    }
    this.nextSweepAt = now + PUBLIC_RATE_WINDOW_MS;
  }

  private evictOverflow(): void {
    while (this.buckets.size > PUBLIC_RATE_MAX_TRACKED) {
      const oldest = this.buckets.keys().next().value;
      if (oldest === undefined) {
        return;
      }
      this.buckets.delete(oldest);
    }
  }
}
