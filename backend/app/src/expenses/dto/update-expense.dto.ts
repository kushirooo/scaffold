import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_MESSAGES,
  MAX_DESCRIPTION_LENGTH,
  MAX_EXPENSE_AMOUNT,
  type ExpenseCategoryValue,
} from '../expense.types.js';
import { EXPENSE_DATE_PATTERN } from './expense-date.js';
import { IsMoney } from './is-money.js';
import { trim } from './trim.js';

/** The rules of `CreateExpenseDto`, each field optional (null is invalid). */
export class UpdateExpenseDto {
  @Transform(trim)
  @ValidateIf((_object, value) => value !== undefined)
  @IsString({ message: EXPENSE_MESSAGES.invalidDescription })
  @MinLength(1, { message: EXPENSE_MESSAGES.invalidDescription })
  @MaxLength(MAX_DESCRIPTION_LENGTH, {
    message: EXPENSE_MESSAGES.invalidDescription,
  })
  description?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsMoney({ message: EXPENSE_MESSAGES.invalidAmount })
  @Min(0.01, { message: EXPENSE_MESSAGES.invalidAmount })
  @Max(MAX_EXPENSE_AMOUNT, { message: EXPENSE_MESSAGES.invalidAmount })
  amount?: number;

  @Transform(trim)
  @ValidateIf((_object, value) => value !== undefined)
  @Matches(EXPENSE_DATE_PATTERN, { message: EXPENSE_MESSAGES.invalidDate })
  @IsDateString({ strict: true }, { message: EXPENSE_MESSAGES.invalidDate })
  expenseDate?: string;

  @Transform(trim)
  @ValidateIf((_object, value) => value !== undefined)
  @IsIn([...EXPENSE_CATEGORIES], { message: EXPENSE_MESSAGES.invalidCategory })
  category?: ExpenseCategoryValue;
}
