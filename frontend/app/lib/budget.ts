import type {
  BudgetAlertLevel,
  ExpenseCategory,
  ProjectHealthStatus,
} from '@/types/budget';

export const BUDGET_ALERT_LABELS: Record<BudgetAlertLevel, string> = {
  NONE: 'On budget',
  BELOW_25: 'Under 25% left',
  BELOW_10: 'Under 10% left',
  EXHAUSTED: 'Budget used up',
};

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  MATERIALS: 'Materials',
  LABOUR: 'Labour',
  EQUIPMENT: 'Equipment',
  SUBCONTRACTOR: 'Subcontractor',
  TRANSPORT: 'Transport',
  PERMITS_FEES: 'Permits & fees',
  PROFESSIONAL_SERVICES: 'Professional services',
  OTHER: 'Other',
};

export const HEALTH_STATUS_LABELS: Record<ProjectHealthStatus, string> = {
  GREEN: 'On track',
  YELLOW: 'At risk',
  RED: 'Urgent',
};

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

export function getBudgetAlertStyles(level: BudgetAlertLevel): {
  badge: string;
  bar: string;
  border: string;
} {
  switch (level) {
    case 'EXHAUSTED':
      return {
        badge: 'bg-red-100 text-red-800 border-red-200',
        bar: 'bg-red-600',
        border: 'border-red-300',
      };
    case 'BELOW_10':
      return {
        badge: 'bg-orange-100 text-orange-800 border-orange-200',
        bar: 'bg-orange-500',
        border: 'border-orange-300',
      };
    case 'BELOW_25':
      return {
        badge: 'bg-amber-100 text-amber-800 border-amber-200',
        bar: 'bg-amber-500',
        border: 'border-amber-300',
      };
    case 'NONE':
    default:
      return {
        badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
        bar: 'bg-emerald-600',
        border: 'border-slate-200',
      };
  }
}

export function getHealthStatusStyles(status: ProjectHealthStatus): string {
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