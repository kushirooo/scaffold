import {
  Controller,
  Get,
  HttpStatus,
  Inject,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { apiError } from '../common/api-error.js';
import { ApiSingleMessageFilter } from '../common/filters/api-single-message.filter.js';
import { AI_CLIENT, type AiClient } from './ai-client.js';
import { AiCreditService } from './ai-credit.service.js';
import { AiSwitchService } from './ai-switch.service.js';
import { AiUsageSummaryService } from './ai-usage-summary.service.js';

/** Administrator-only AI credit and usage. Reads only cached values and our own log. */
@Controller('ai')
@UseGuards(JwtAuthGuard)
@UseFilters(ApiSingleMessageFilter)
export class AiUsageController {
  constructor(
    @Inject(AI_CLIENT) private readonly client: AiClient,
    private readonly credit: AiCreditService,
    private readonly summary: AiUsageSummaryService,
    private readonly aiSwitch: AiSwitchService,
  ) {}

  @Get('usage')
  async usage(@CurrentUser() user: AuthenticatedUser) {
    if (user.role !== 'ADMIN') {
      throw apiError(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN_ROLE',
        'You do not have permission to do this.',
      );
    }
    const { reading, lastError } = this.credit.snapshot();
    return {
      data: {
        aiEnabled: this.client.enabled,
        creditCheck: this.credit.checkMode(),
        credit:
          reading || lastError
            ? {
                isAvailable: reading?.isAvailable ?? null,
                balances: reading?.balances ?? [],
                checkedAt: reading?.checkedAt.toISOString() ?? null,
                lastError,
              }
            : null,
        aiSwitch: await this.aiSwitch.state(),
        usage: await this.summary.today(),
      },
    };
  }
}
