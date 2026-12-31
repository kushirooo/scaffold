import { AiAvailabilityService } from './ai-availability.service.js';
import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthModule } from '../auth/auth.module.js';
import { AI_CLIENT, type AiClient } from './ai-client.js';
import { AiCreditService } from './ai-credit.service.js';
import { AiJobRunner } from './ai-job-runner.js';
import { AiRateLimiter } from './ai-rate-limiter.js';
import { AiSettingsController } from './ai-settings.controller.js';
import { AiSettingsService } from './ai-settings.service.js';
import { AiStatusController } from './ai-status.controller.js';
import { AiSwitchService } from './ai-switch.service.js';
import { AiUsageController } from './ai-usage.controller.js';
import { AiUsageService } from './ai-usage.service.js';
import { AiUsageSummaryService } from './ai-usage-summary.service.js';
import { AiService } from './ai.service.js';
import { DeepSeekAiClient } from './deepseek-ai.client.js';
import { DisabledAiClient } from './disabled-ai.client.js';

const logger = new Logger('AiModule');

/** The slice of `ConfigService` the client factory reads. */
export interface AiClientConfigSource {
  getOrThrow<T>(key: string): T;
}

/**
 * Picks the client at boot: DeepSeek when `DEEPSEEK_API_KEY` is set, otherwise
 * the disabled client (AI off; every feature uses its fallback).
 */
export function createAiClient(config: AiClientConfigSource): AiClient {
  const apiKey = config.getOrThrow<string>('DEEPSEEK_API_KEY');
  if (!apiKey) {
    if (config.getOrThrow<string>('NODE_ENV') !== 'test') {
      logger.warn('DEEPSEEK_API_KEY is blank: AI is off');
    }
    return new DisabledAiClient();
  }

  return new DeepSeekAiClient({
    apiKey,
    baseUrl: config.getOrThrow<string>('DEEPSEEK_BASE_URL'),
  });
}

/**
 * Shared AI foundation (Sprint 3). A story module imports `AiModule` and
 * injects `AiService`, `AiUsageService`, `AiRateLimiter` or `AiJobRunner`.
 * `AI_CLIENT` is exported so tests can replace it with a scripted client.
 */
@Module({
  imports: [AuthModule],
  controllers: [AiStatusController, AiUsageController, AiSettingsController],
  providers: [
    AiAvailabilityService,
    AiService,
    AiUsageService,
    AiUsageSummaryService,
    AiCreditService,
    AiSwitchService,
    AiSettingsService,
    AiRateLimiter,
    AiJobRunner,
    {
      provide: AI_CLIENT,
      useFactory: createAiClient,
      inject: [ConfigService],
    },
  ],
  exports: [AI_CLIENT, AiService, AiUsageService, AiRateLimiter, AiJobRunner],
})
export class AiModule {}
