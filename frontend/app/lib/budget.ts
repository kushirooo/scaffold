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

export function getBudgetAlertStyles(level: BudgetAlertLevel): {
  badge: string;
  border: string;
} {
  switch (level) {
    case 'EXHAUSTED':
      return {
        badge: 'bg-red-100 text-red-800 border-red-200',
        border: 'border-red-300',
      };
    case 'BELOW_10':
      return {
        badge: 'bg-orange-100 text-orange-800 border-orange-200',
        border: 'border-orange-300',
      };
    case 'BELOW_25':
      return {
        badge: 'bg-amber-100 text-amber-800 border-amber-200',
        border: 'border-amber-300',
      };
    case 'NONE':
    default:
      return {
        badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
        border: 'border-slate-200',
      };
  }
}

export function getHealthStatusStyles(status: HealthStatus): string {
  switch (status) {
    case 'RED':
      return 'bg-red-100 text-red-800 border-red-200';
    case 'YELLOW':
      return 'bg-amber-100 text-amber-800 border-amber-200';
    case 'GREEN':
    default:
      return 'bg-emerald-100 text-emerald-800 border-emerald-200';
  }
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

export function formatMonthLabel(yearMonth: string): string {
  const [year, month] = yearMonth.split('-').map(Number);
  if (!year || !month) return yearMonth;
  const date = new Date(Date.UTC(year, month - 1, 1));
  return date.toLocaleString('en-MY', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}