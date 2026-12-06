import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { DELAY_CATEGORIES, DELAY_TARGET_TYPES } from '../delay.types.js';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CreateDelayDto {
  @IsIn([...DELAY_TARGET_TYPES], {
    message: 'The delay must be for a task or a milestone.',
  })
  targetType: (typeof DELAY_TARGET_TYPES)[number];

  @IsUUID('4', { message: 'Select a valid task or milestone.' })
  targetId: string;

  @IsIn([...DELAY_CATEGORIES], { message: 'Select a valid delay category.' })
  category: (typeof DELAY_CATEGORIES)[number];

  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(500, {
    message: 'The explanation must be 500 characters or fewer.',
  })
  explanation?: string | null;
}
