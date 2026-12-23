import { AiAvailabilityService } from './ai-availability.service.js';
import { Controller, Get, UseFilters, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { ApiSingleMessageFilter } from '../common/filters/api-single-message.filter.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';

@Controller('ai')
@UseGuards(JwtAuthGuard)
@UseFilters(ApiSingleMessageFilter)
export class AiStatusController {
  constructor(private readonly availability: AiAvailabilityService) {}
  @Get('status')
  async status(@CurrentUser() user: AuthenticatedUser) {
    return { data: await this.availability.status(user.role === 'ADMIN') };
  }
}
