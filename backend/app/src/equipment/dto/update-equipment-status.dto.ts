import { Transform } from 'class-transformer';
import { IsIn, IsString, MaxLength, ValidateIf } from 'class-validator';
import { EQUIPMENT_STATUSES } from '../equipment.types.js';

export class UpdateEquipmentStatusDto {
  @IsIn(EQUIPMENT_STATUSES.filter((status) => status !== 'IN_USE'))
  status: Exclude<(typeof EQUIPMENT_STATUSES)[number], 'IN_USE'>;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(2000)
  notes?: string | null;
}
