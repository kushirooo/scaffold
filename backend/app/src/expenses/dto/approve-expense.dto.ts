import { IsISO8601, IsString, Matches } from 'class-validator';
import { EXPENSE_MESSAGES } from '../expense.types.js';

/** A full timestamp: date, time and a `Z` or offset. A bare date never matches. */
const TIMESTAMP =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/;

export class ApproveExpenseDto {
  @IsString({ message: EXPENSE_MESSAGES.invalidExpectedUpdatedAt })
  @Matches(TIMESTAMP, { message: EXPENSE_MESSAGES.invalidExpectedUpdatedAt })
  @IsISO8601(
    { strict: true, strictSeparator: true },
    { message: EXPENSE_MESSAGES.invalidExpectedUpdatedAt },
  )
  expectedUpdatedAt: string;
}
