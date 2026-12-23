import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';
import {
  EXPENSE_MESSAGES,
  MAX_REJECTION_REASON_LENGTH,
} from '../expense.types.js';
import { ApproveExpenseDto } from './approve-expense.dto.js';
import { trim } from './trim.js';

export class RejectExpenseDto extends ApproveExpenseDto {
  @Transform(trim)
  @IsString({ message: EXPENSE_MESSAGES.reasonRequired })
  @MinLength(1, { message: EXPENSE_MESSAGES.reasonRequired })
  // A missing or non-string reason also fails this rule: it still means
  // "required", not "too long".
  @MaxLength(MAX_REJECTION_REASON_LENGTH, {
    message: ({ value }) =>
      typeof value === 'string'
        ? EXPENSE_MESSAGES.reasonTooLong
        : EXPENSE_MESSAGES.reasonRequired,
  })
  reason: string;
}
