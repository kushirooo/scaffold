/**
 * `YYYY-MM-DD` with a year from 1900. PostgreSQL rejects year 0, which would
 * end as a 500, so an earlier year is an invalid date.
 */
export const EXPENSE_DATE_PATTERN = /^(19\d{2}|[2-9]\d{3})-\d{2}-\d{2}$/;
