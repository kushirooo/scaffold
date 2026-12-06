import type { DelayCategory } from '@/types/delay';

export const DELAY_CATEGORY_ORDER: DelayCategory[] = [
  'RESOURCE_SHORTAGE',
  'SCOPE_CHANGE',
  'EXTERNAL_FACTOR',
  'TECHNICAL_ISSUE',
  'COMMUNICATION_DELAY',
  'OTHER',
];

export const DELAY_CATEGORY_LABELS: Record<DelayCategory, string> = {
  RESOURCE_SHORTAGE: 'Resource Shortage',
  SCOPE_CHANGE: 'Scope Change',
  EXTERNAL_FACTOR: 'External Factor',
  TECHNICAL_ISSUE: 'Technical Issue',
  COMMUNICATION_DELAY: 'Communication Delay',
  OTHER: 'Other',
};

/** Tailwind badge classes (background + text), one distinct hue per category. */
export const DELAY_CATEGORY_BADGE: Record<DelayCategory, string> = {
  RESOURCE_SHORTAGE: 'bg-amber-100 text-amber-900',
  SCOPE_CHANGE: 'bg-purple-100 text-purple-900',
  EXTERNAL_FACTOR: 'bg-sky-100 text-sky-900',
  TECHNICAL_ISSUE: 'bg-red-100 text-red-900',
  COMMUNICATION_DELAY: 'bg-emerald-100 text-emerald-900',
  OTHER: 'bg-slate-200 text-slate-800',
};

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/** 'YYYY-MM-DD' (or ISO date-time) → '03 Dec 2026'. Unparseable input is returned as-is. */
export function formatDelayDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  const month = MONTHS[Number(match[2]) - 1];
  if (!month) return value;
  return `${match[3]} ${month} ${match[1]}`;
}

/** ISO instant → '06 Dec 2026, 8:33 pm' in Asia/Kuala_Lumpur. */
export function formatDelayDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kuala_Lumpur',
    day: '2-digit',
    month: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const period = get('dayPeriod').toLowerCase();
  // Month comes from MONTHS: ICU's short month for September is "Sept".
  const month = MONTHS[Number(get('month')) - 1] ?? get('month');
  return `${get('day')} ${month} ${get('year')}, ${get('hour')}:${get('minute')} ${period}`;
}

/** 'YYYY-MM' → 'Jul 2026'. */
export function formatMonthLabel(value: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(value);
  if (!match) return value;
  const month = MONTHS[Number(match[2]) - 1];
  return month ? `${month} ${match[1]}` : value;
}

/** Evenly spaced integer axis ticks from 0 covering `max` (about 4 intervals). */
export function niceAxisTicks(max: number): number[] {
  if (!Number.isFinite(max) || max <= 0) return [0, 1];
  const rough = max / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(
    1,
    [1, 2, 5, 10].map((m) => m * magnitude).find((s) => s >= rough) ??
      10 * magnitude,
  );
  const ticks: number[] = [];
  for (let value = 0; value < max + step; value += step) {
    ticks.push(value);
    if (value >= max) break;
  }
  return ticks;
}

/** '1 delay record' / '7 delay records'. */
export function pluralize(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}
