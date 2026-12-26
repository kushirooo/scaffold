import {
  Controller,
  Get,
  Res,
  UseFilters,
  UseGuards,
  type INestApplication,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Response } from 'express';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { ApiSingleMessageFilter } from '../common/filters/api-single-message.filter.js';
import { setPublicCache } from './public-cache.js';
import { PublicRateLimitGuard } from './public-rate-limit.guard.js';
import { PUBLIC_RATE_LIMIT } from './public-rate-limiter.js';
import { PublicModule } from './public.module.js';

@Controller('public/probe')
@UseGuards(PublicRateLimitGuard)
@UseFilters(ApiSingleMessageFilter)
class ProbeController {
  @Get('one')
  one(@Res({ passthrough: true }) response: Response) {
    setPublicCache(response);
    return { data: 1 };
  }

  @Get('two')
  two() {
    return { data: 2 };
  }
}

describe('public route pieces', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [PublicModule],
      controllers: [ProbeController],
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });
  afterAll(async () => {
    await app.close();
  });

  it('caches for 60 s, then answers 429 across routes with Retry-After', async () => {
    const server = app.getHttpServer();
    const first = await request(server).get('/public/probe/one').expect(200);
    expect(first.headers['cache-control']).toBe('public, max-age=60');

    for (let index = 1; index < PUBLIC_RATE_LIMIT; index += 1) {
      await request(server).get('/public/probe/two').expect(200);
    }

    const limited = await request(server).get('/public/probe/one').expect(429);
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
