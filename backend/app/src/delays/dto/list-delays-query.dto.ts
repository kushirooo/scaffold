import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { DELAY_CATEGORIES, DELAY_TARGET_TYPES } from '../delay.types.js';

export class ListDelaysQueryDto {
  @IsOptional()
  @IsIn([...DELAY_CATEGORIES], { message: 'Select a valid delay category.' })
  category?: (typeof DELAY_CATEGORIES)[number];

  @IsOptional()
  @IsIn([...DELAY_TARGET_TYPES], {
    message: 'The delay must be for a task or a milestone.',
  })
  targetType?: (typeof DELAY_TARGET_TYPES)[number];

  @IsOptional()
  @IsUUID('4', { message: 'Select a valid task or milestone.' })
  targetId?: string;
}
