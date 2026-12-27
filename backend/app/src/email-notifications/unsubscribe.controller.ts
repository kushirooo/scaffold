import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Res,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { ApiSingleMessageFilter } from '../common/filters/api-single-message.filter.js';
import { PublicRateLimitGuard } from '../public/public-rate-limit.guard.js';
import {
  UnsubscribeBodyDto,
  UnsubscribeQueryDto,
} from './dto/unsubscribe.dto.js';
import { UnsubscribeService } from './unsubscribe.service.js';

/**
 * Contract 14.3 and 14.4: public routes (1.1). No cookie is read, the rate
 * limit applies, and a POST still needs `X-MARS-CSRF: 1`. The answers hold a
 * masked address and a switch that the click itself changes, so they are not
 * given the shared public cache: `no-store`.
 */
@Controller('email-preferences/unsubscribe')
@UseGuards(PublicRateLimitGuard)
@UseFilters(ApiSingleMessageFilter)
export class UnsubscribeController {
  constructor(private readonly unsubscribe: UnsubscribeService) {}

  @Get()
  async check(
    @Query() query: UnsubscribeQueryDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    response.setHeader('Cache-Control', 'no-store');
    return { data: await this.unsubscribe.check(query.token) };
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  async submit(
    @Body() body: UnsubscribeBodyDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    response.setHeader('Cache-Control', 'no-store');
    return this.unsubscribe.unsubscribe(body.token, body.all ?? false);
  }
}
