import {
  Body,
  Controller,
  Get,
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
import { CreateExpenseDto } from './dto/create-expense.dto.js';
import { ListExpensesQueryDto } from './dto/list-expenses-query.dto.js';
import { ExpensesService } from './expenses.service.js';

/** Contract 10.1 and 10.2. */
@Controller('projects/:projectId/expenses')
@UseGuards(JwtAuthGuard)
@UseFilters(ApiSingleMessageFilter)
export class ProjectExpensesController {
  constructor(private readonly expenses: ExpensesService) {}

  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', ParseUuidPipe) projectId: string,
    @Body() input: CreateExpenseDto,
  ) {
    return this.expenses.createForProject(user, projectId, input);
  }

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId', ParseUuidPipe) projectId: string,
    @Query() query: ListExpensesQueryDto,
  ) {
    const data = await this.expenses.listForProject(user, projectId, query);
    return { data };
  }
}
