import { ValidateBy, type ValidationOptions } from 'class-validator';

/** Plain digits with 0 to 2 decimals. `String(1e-7)` is `1e-7`, which fails. */
const MONEY_TEXT = /^\d+(\.\d{1,2})?$/;

/** A finite number written as plain digits with at most 2 decimal places. */
export function isMoney(value: unknown): boolean {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    MONEY_TEXT.test(String(value))
  );
}

/**
 * Replaces `IsNumber({ maxDecimalPlaces: 2 })`: class-validator 0.15.1 throws
 * a `TypeError` for a value such as `1e-7` (its text has no `.`), which would
 * end as a 500 instead of a 400.
 */
export function IsMoney(options?: ValidationOptions): PropertyDecorator {
  return ValidateBy(
    { name: 'isMoney', validator: { validate: isMoney } },
    options,
  );
}
