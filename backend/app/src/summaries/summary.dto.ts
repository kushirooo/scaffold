import { Allow } from 'class-validator';
import { apiError } from '../common/api-error.js';
import { SUMMARY_FOCUSES, type SummaryFocusValue } from './summary.types.js';

export class GenerateSummaryDto {
  @Allow()
  focus?: unknown;
}

export function summaryFocus(value: unknown): SummaryFocusValue {
  if (value === undefined) return 'GENERAL';
  const focus = SUMMARY_FOCUSES.find((option) => option === value);
  if (!focus)
    throw apiError(400, 'INVALID_FOCUS', 'Select a valid summary focus.');
  return focus;
}
