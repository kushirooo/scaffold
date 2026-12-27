import {
  Body,
  Controller,
  Get,
  Post,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { ApiSingleMessageFilter } from '../common/filters/api-single-message.filter.js';
import { AdminOnlyGuard } from './admin-only.guard.js';
import { AnnouncementsService } from './announcements.service.js';
import { CreateAnnouncementDto } from './dto/create-announcement.dto.js';

/** Contract 14.5 and 14.6. Admin only. */
@Controller('announcements')
@UseGuards(JwtAuthGuard, AdminOnlyGuard)
@UseFilters(ApiSingleMessageFilter)
export class AnnouncementsController {
  constructor(private readonly announcements: AnnouncementsService) {}

  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: CreateAnnouncementDto,
  ) {
    return this.announcements.create(user, input);
  }

  @Get()
  async list(@CurrentUser() user: AuthenticatedUser) {
    return { data: await this.announcements.list(user) };
  }
}
