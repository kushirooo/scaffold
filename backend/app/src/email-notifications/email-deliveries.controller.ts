import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { ApiSingleMessageFilter } from '../common/filters/api-single-message.filter.js';
import { ParseUuidPipe } from '../common/pipes/parse-uuid.pipe.js';
import { AdminOnlyGuard } from './admin-only.guard.js';
import { ListDeliveriesQueryDto } from './dto/list-deliveries-query.dto.js';
import { EmailDeliveriesService } from './email-deliveries.service.js';

/** Contract 14.7 and 14.8. Admin only. */
@Controller('email-deliveries')
@UseGuards(JwtAuthGuard, AdminOnlyGuard)
@UseFilters(ApiSingleMessageFilter)
export class EmailDeliveriesController {
  constructor(private readonly deliveries: EmailDeliveriesService) {}

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListDeliveriesQueryDto,
  ) {
    return { data: await this.deliveries.list(user, query.status) };
  }

  @Post(':deliveryId/retry')
  @HttpCode(HttpStatus.OK)
  retry(
    @CurrentUser() user: AuthenticatedUser,
    @Param('deliveryId', ParseUuidPipe) deliveryId: string,
  ) {
    return this.deliveries.retry(user, deliveryId);
  }
}
