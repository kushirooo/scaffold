import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { AttachmentUploadInterceptor } from '../attachments/attachment-upload.interceptor.js';
import type { UploadedFile as UploadedFileShape } from '../attachments/attachment.types.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { ApiSingleMessageFilter } from '../common/filters/api-single-message.filter.js';
import { ParseUuidPipe } from '../common/pipes/parse-uuid.pipe.js';
import { CreateExpenseDto } from './dto/create-expense.dto.js';
import { ApproveExpenseDto } from './dto/approve-expense.dto.js';
import { ApprovalsQueryDto } from './dto/approvals-query.dto.js';
import { ListExpensesQueryDto } from './dto/list-expenses-query.dto.js';
import { RejectExpenseDto } from './dto/reject-expense.dto.js';
import { UpdateExpenseDto } from './dto/update-expense.dto.js';
import { ExpenseApprovalsService } from './expense-approvals.service.js';
import { ExpensesService } from './expenses.service.js';

/**
 * Contract 10.3–10.7. The static `general` routes come before the
 * `:expenseId` routes, so `general` is never parsed as an id. `approvals` is
 * declared before them for the same reason.
 */
@Controller('expenses')
@UseGuards(JwtAuthGuard)
@UseFilters(ApiSingleMessageFilter)
export class ExpensesController {
  constructor(
    private readonly expenses: ExpensesService,
    private readonly approvals: ExpenseApprovalsService,
  ) {}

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

  @Get('approvals')
  async approvalQueue(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ApprovalsQueryDto,
  ) {
    const data = await this.approvals.queue(user, query);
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

  /** Contract 10.5. The interceptor runs first: 413 or a bad upload shape. */
  @Post(':expenseId/receipt')
  @HttpCode(200)
  @UseInterceptors(AttachmentUploadInterceptor)
  uploadReceipt(
    @CurrentUser() user: AuthenticatedUser,
    @Param('expenseId', ParseUuidPipe) expenseId: string,
    @UploadedFile() file: UploadedFileShape | undefined,
  ) {
    return this.expenses.uploadReceipt(user, expenseId, file);
  }

  /** Contract 10.6. */
  @Delete(':expenseId/receipt')
  removeReceipt(
    @CurrentUser() user: AuthenticatedUser,
    @Param('expenseId', ParseUuidPipe) expenseId: string,
  ) {
    return this.expenses.removeReceipt(user, expenseId);
  }

  /** Contract 10.9. */
  @Post(':expenseId/approve')
  @HttpCode(200)
  approve(
    @CurrentUser() user: AuthenticatedUser,
    @Param('expenseId', ParseUuidPipe) expenseId: string,
    @Body() input: ApproveExpenseDto,
  ) {
    return this.approvals.approve(user, expenseId, input.expectedUpdatedAt);
  }

  /** Contract 10.10. */
  @Post(':expenseId/reject')
  @HttpCode(200)
  reject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('expenseId', ParseUuidPipe) expenseId: string,
    @Body() input: RejectExpenseDto,
  ) {
    return this.approvals.reject(
      user,
      expenseId,
      input.expectedUpdatedAt,
      input.reason,
    );
  }
}
