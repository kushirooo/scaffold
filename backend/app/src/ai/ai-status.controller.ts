import { Controller, Get, Inject, UseFilters, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { ApiSingleMessageFilter } from '../common/filters/api-single-message.filter.js';
import { AI_CLIENT, type AiClient } from './ai-client.js';

@Controller('ai')
@UseGuards(JwtAuthGuard)
@UseFilters(ApiSingleMessageFilter)
export class AiStatusController {
  constructor(@Inject(AI_CLIENT) private readonly client: AiClient) {}

  /** Tells the screens whether AI is on. Never calls the provider, never returns the key, URL or model. */
  @Get('status')
  status(): { data: { enabled: boolean } } {
    return { data: { enabled: this.client.enabled } };
  }
}
