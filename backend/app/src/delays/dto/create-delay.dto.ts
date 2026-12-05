import { Transform } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import {
  DELAY_CATEGORIES,
  DELAY_TARGET_TYPES,
} from '../delay.types.js';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CreateDelayDto {
  @IsIn([...DELAY_TARGET_TYPES], { message: 'Select a valid delay target.' })
  targetType: (typeof DELAY_TARGET_TYPES)[number];

  @IsUUID('4', { message: 'Select a valid task or milestone.' })
  targetId: string;

  @IsIn([...DELAY_CATEGORIES], { message: 'Select a valid delay category.' })
  category: (typeof DELAY_CATEGORIES)[number];

  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(4000, {
    message: 'Explanation must be 4000 characters or fewer.',
  })
  explanation?: string | null;
}
