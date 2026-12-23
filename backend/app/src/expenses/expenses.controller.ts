import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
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
import { UpdateExpenseDto } from './dto/update-expense.dto.js';
import { ExpensesService } from './expenses.service.js';

/**
 * Contract 10.3, 10.4 and 10.7. The static `general` routes come before the
 * `:expenseId` routes, so `general` is never parsed as an id. Later cards add
 * `approvals` above the `:expenseId` routes too.
 */
@Controller('expenses')
@UseGuards(JwtAuthGuard)
@UseFilters(ApiSingleMessageFilter)
export class ExpensesController {
  constructor(private readonly expenses: ExpensesService) {}

  @Post('general')
  createGeneral(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: CreateExpenseDto,
  ) {
    return this.expenses.createGeneral(user, input);
  }

  @Get('general')
  async listGeneral(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListExpensesQueryDto,
  ) {
    const data = await this.expenses.listGeneral(user, query);
    return { data };
  }

  @Patch(':expenseId')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('expenseId', ParseUuidPipe) expenseId: string,
    @Body() input: UpdateExpenseDto,
  ) {
    return this.expenses.update(user, expenseId, input);
  }

  @Delete(':expenseId')
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('expenseId', ParseUuidPipe) expenseId: string,
  ) {
    return this.expenses.remove(user, expenseId);
  }
}
