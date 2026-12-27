import { PUBLIC_RATE_LIMIT } from '../src/public/public-rate-limiter.js';
import {
  api,
  closeWorld,
  createWorld,
  type StakeholderWorld,
} from './support/stakeholder-world.js';

describe('US13 public route rate limit (e2e)', () => {
  let world: StakeholderWorld;

  beforeAll(async () => {
    // The real limiter, not the open one the other suites use.
    world = await createWorld({ realLimiter: true });
  }, 60_000);

  afterAll(async () => {
    if (world) {
      await closeWorld(world);
    }
  }, 30_000);

  it('answers the 121st request in a minute with 429 and ignores the cookie', async () => {
    const client = api(world.app);
    for (let index = 0; index < PUBLIC_RATE_LIMIT; index += 1) {
      // Half the calls carry a cookie: it makes no difference to the count.
      const cookie = index % 2 === 0 ? world.admin.cookie : undefined;
      await client.get('/public/progress-updates', cookie).expect(200);
    }
    const limited = await client.get('/public/progress-updates').expect(429);
    expect(limited.headers['retry-after']).toBe('60');
    expect(limited.headers['cache-control']).toBeUndefined();
    expect(limited.body).toEqual({
      statusCode: 429,
      error: 'Too Many Requests',
      message: 'Too many requests. Try again in a minute.',
      code: 'RATE_LIMITED',
    });
  });
});
