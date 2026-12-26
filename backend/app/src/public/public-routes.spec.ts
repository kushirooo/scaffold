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
import { apiError } from '../common/api-error.js';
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

  @Get('failing')
  failing(@Res({ passthrough: true }) response: Response) {
    setPublicCache(response);
    throw apiError(404, 'NOT_FOUND', 'The item was not found.');
  }
}

describe('public route pieces', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      imports: [PublicModule],
      controllers: [ProbeController],
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });
  afterEach(async () => {
    await app.close();
  });

  it('never lets an error be cached', async () => {
    const response = await request(app.getHttpServer())
      .get('/public/probe/failing')
      .expect(404);
    expect(response.headers['cache-control']).toBeUndefined();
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
    expect(limited.body).toEqual({
      statusCode: 429,
      error: 'Too Many Requests',
      message: 'Too many requests. Try again in a minute.',
      code: 'RATE_LIMITED',
    });
  });
});
