import { IsIn, IsOptional } from 'class-validator';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_MESSAGES,
  EXPENSE_ORDERS,
  EXPENSE_STATUSES,
  type ExpenseCategoryValue,
  type ExpenseOrder,
  type ExpenseStatusValue,
} from '../expense.types.js';

export class ListExpensesQueryDto {
  @IsOptional()
  @IsIn([...EXPENSE_STATUSES], { message: EXPENSE_MESSAGES.invalidStatus })
  status?: ExpenseStatusValue;

  @IsOptional()
  @IsIn([...EXPENSE_CATEGORIES], { message: EXPENSE_MESSAGES.invalidCategory })
  category?: ExpenseCategoryValue;

  @IsOptional()
  @IsIn([...EXPENSE_ORDERS], { message: EXPENSE_MESSAGES.invalidOrder })
  order?: ExpenseOrder;
}
