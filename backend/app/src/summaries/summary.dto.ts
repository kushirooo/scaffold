import { IsIn, IsOptional } from 'class-validator';
import { SUMMARY_FOCUSES, type SummaryFocusValue } from './summary.types.js';

export class GenerateSummaryDto {
  @IsOptional()
  @IsIn(SUMMARY_FOCUSES)
  focus?: SummaryFocusValue;
}
