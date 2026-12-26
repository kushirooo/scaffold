import { formatMonthYear } from './format.ts';
import { BUDGET_ALERT_TONE, HEALTH_TONE, TONE_BADGE, type Tone } from './tones.ts';
import type { BudgetAlertLevel } from '@/types/expenses';
import type { HealthStatus } from '@/types/dashboard';

export function formatMoneyRM(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = Math.abs(safe).toLocaleString('en-MY', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return safe < 0 ? `-RM ${formatted}` : `RM ${formatted}`;
}

export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  return `${value.toFixed(1)}%`;
}

export function getBudgetBarPercent(percentUsed: number | null): number {
  if (percentUsed === null || !Number.isFinite(percentUsed) || percentUsed <= 0) {
    return 0;
  }
  return Math.min(100, Math.round(percentUsed));
}

/** Progress fills are always brand navy (plan §2); only the badge and border carry the alert colour. */
export const BUDGET_BAR_FILL = 'bg-brand-navy';

/** Badge and edge classes for a budget alert level (tones from lib/tones.ts). */
export function getBudgetAlertStyles(level: BudgetAlertLevel): {
  badge: string;
  border: string;
} {
  const tone = BUDGET_ALERT_TONE[level] ?? 'success';
  return {
    badge: TONE_BADGE[tone],
    border: level === 'NONE' ? 'border-outline' : TONE_EDGE[tone],
  };
}

const TONE_EDGE: Record<Tone, string> = {
  success: 'border-success-edge',
  warning: 'border-warning-edge',
  danger: 'border-danger-edge',
  info: 'border-info-edge',
  neutral: 'border-neutral-edge',
};

export function getHealthStatusStyles(status: HealthStatus): string {
  return TONE_BADGE[HEALTH_TONE[status] ?? 'success'];
}

/**
 * Days-left text for the timeline. A negative `daysRemaining` never reads as
 * "-12d left": it is "overdue" only while the project is past its end date
 * and not completed (contract §4.4 `isPastEndDate`), otherwise "ended".
 * Pass the project's stored status so a COMPLETED project reads "Completed".
 */
export function getDaysLeftLabel(
  timeline: { daysRemaining: number; isPastEndDate: boolean },
  projectStatus?: string,
): string {
  const { daysRemaining, isPastEndDate } = timeline;
  // A COMPLETED project that finished early must not read "Nd left".
  if (projectStatus?.toUpperCase() === 'COMPLETED') return 'Completed';
  if (daysRemaining < 0) {
    const days = Math.abs(daysRemaining);
    return isPastEndDate ? `${days}d overdue` : `Ended ${days}d ago`;
  }
  return `${daysRemaining}d left`;
}

export function getBudgetCsvFilename(projectId: string, today: string): string {
  return `project-${projectId}-budget-summary-${today}.csv`;
}

/** 'YYYY-MM' → 'Dec 2026' (three-letter months, never 'Sept'). */
export function formatMonthLabel(yearMonth: string): string {
  return formatMonthYear(yearMonth);
}
