import { IsIn, IsOptional, IsUUID } from 'class-validator';
import {
  EXPENSE_MESSAGES,
  EXPENSE_STATUSES,
  type ExpenseStatusValue,
} from '../expense.types.js';

export class ApprovalsQueryDto {
  /** Default `PENDING`. */
  @IsOptional()
  @IsIn([...EXPENSE_STATUSES], { message: EXPENSE_MESSAGES.invalidStatus })
  status?: ExpenseStatusValue;

  @IsOptional()
  @IsUUID('all', { message: EXPENSE_MESSAGES.invalidId })
  projectId?: string;
}
