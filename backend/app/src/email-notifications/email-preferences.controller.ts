import {
  Body,
  Controller,
  Get,
  Patch,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { ApiSingleMessageFilter } from '../common/filters/api-single-message.filter.js';
import { UpdateEmailPreferencesDto } from './dto/update-email-preferences.dto.js';
import { EMAIL_MESSAGES } from './email-notifications.messages.js';
import { EmailPreferencesService } from './email-preferences.service.js';

/** Contract 14.1 and 14.2. Any signed-in role. */
@Controller('me/email-preferences')
@UseGuards(JwtAuthGuard)
@UseFilters(ApiSingleMessageFilter)
export class EmailPreferencesController {
  constructor(private readonly preferences: EmailPreferencesService) {}

  @Get()
  async get(@CurrentUser() user: AuthenticatedUser) {
    return { data: await this.preferences.get(user) };
  }

  @Patch()
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: UpdateEmailPreferencesDto,
  ) {
    const data = await this.preferences.update(user, input);
    return { message: EMAIL_MESSAGES.settingsSaved, data };
  }
}
