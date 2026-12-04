import { IsIn, IsString, MaxLength, ValidateIf } from 'class-validator';
import { EQUIPMENT_STATUSES } from '../equipment.types.js';

export class ListEquipmentQueryDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsIn(EQUIPMENT_STATUSES)
  status?: (typeof EQUIPMENT_STATUSES)[number];

  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @MaxLength(100)
  type?: string;
}
