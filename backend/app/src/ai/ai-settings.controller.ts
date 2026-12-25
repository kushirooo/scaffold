import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Patch,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { apiError } from '../common/api-error.js';
import { ApiSingleMessageFilter } from '../common/filters/api-single-message.filter.js';
import { AiSettingsService } from './ai-settings.service.js';

/** Administrator-only switch for every AI feature. */
@Controller('ai')
@UseGuards(JwtAuthGuard)
@UseFilters(ApiSingleMessageFilter)
export class AiSettingsController {
  constructor(private readonly settings: AiSettingsService) {}

  // The role is checked before the body, so a non-Admin always gets 403.
  @Patch('settings')
  @HttpCode(HttpStatus.OK)
  update(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    if (user.role !== 'ADMIN') {
      throw apiError(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN_ROLE',
        'You do not have permission to do this.',
      );
    }
    return this.settings.update(user, body);
  }
}
