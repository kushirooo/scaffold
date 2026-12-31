/**
 * Display formats shared by every screen (DESIGN.md v1.3, decisions W1–W3).
 *
 * - Dates:       `12 Jan 2027`              (two-digit day, three-letter month)
 * - Date + time: `12 Jan 2027, 2:05 PM MYT` (Asia/Kuala_Lumpur, 12-hour)
 * - Months:      `Jan 2027`
 * - Money:       `RM 58,900.99`
 *
 * Use these for anything shown to people. Values sent to the API or placed in
 * `<input type="date">` stay as `YYYY-MM-DD`.
 */

export const APP_TIME_ZONE = 'Asia/Kuala_Lumpur';
export const APP_TIME_ZONE_LABEL = 'MYT';

// Our own month names: ICU writes September as "Sept" in en-GB.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

type DateInput = string | number | Date | null | undefined;

interface Parts {
  year: string;
  month: number;
  day: string;
}

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

function toDate(value: DateInput): Date | null {
  if (value === null || value === undefined || value === '') return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function zonedParts(date: Date, timeZone: string): Parts {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: 'numeric',
    day: '2-digit',
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return { year: get('year'), month: Number(get('month')), day: get('day') };
}

/**
 * `'2027-01-12'`, an ISO instant or a `Date` → `'12 Jan 2027'`.
 * Calendar dates (`YYYY-MM-DD`) are never shifted by time zone.
 * Missing or unparseable input returns `fallback` (default `'—'`).
 */
export function formatDate(
  value: DateInput,
  fallback = '—',
  timeZone: string = APP_TIME_ZONE,
): string {
  if (typeof value === 'string') {
    const match = DATE_ONLY.exec(value);
    if (match) {
      const month = MONTHS[Number(match[2]) - 1];
      return month ? `${match[3]} ${month} ${match[1]}` : fallback;
    }
  }
  const date = toDate(value);
  if (!date) return fallback;
  const { year, month, day } = zonedParts(date, timeZone);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

/** ISO instant or `Date` → `'12 Jan 2027, 2:05 PM MYT'` in Asia/Kuala_Lumpur. */
export function formatDateTime(value: DateInput, fallback = '—'): string {
  const date = toDate(value);
  if (!date) return fallback;
  const time = new Intl.DateTimeFormat('en-US', {
    timeZone: APP_TIME_ZONE,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
  return `${formatDate(date)}, ${time} ${APP_TIME_ZONE_LABEL}`;
}

/** `'2026-09'` → `'Sep 2026'`. Unparseable input is returned as-is. */
export function formatMonthYear(yearMonth: string): string {
  const match = /^(\d{4})-(\d{2})/.exec(yearMonth);
  const month = match ? MONTHS[Number(match[2]) - 1] : undefined;
  return match && month ? `${month} ${match[1]}` : yearMonth;
}

/** `58900.99` → `'RM 58,900.99'`; negatives → `'-RM 1,000.00'`. */
export function formatMoney(amount: number | string | null | undefined): string {
  const value = typeof amount === 'string' ? Number(amount) : amount;
  const safe = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  const formatted = Math.abs(safe).toLocaleString('en-MY', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return safe < 0 ? `-RM ${formatted}` : `RM ${formatted}`;
}
