import type {
  DelaySeverityLevel,
  MitigationStrategy,
} from '@/types/delay-analysis';

export const SEVERITY_LABELS: Record<DelaySeverityLevel, string> = {
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
  CRITICAL: 'Critical',
};

export const PRIORITY_LABELS: Record<MitigationStrategy['priority'], string> = {
  LOW: 'Low priority',
  MEDIUM: 'Medium priority',
  HIGH: 'High priority',
};

export function getSeverityStyles(level: DelaySeverityLevel): {
  badge: string;
  border: string;
  bg: string;
} {
  switch (level) {
    case 'CRITICAL':
      return {
        badge: 'bg-red-100 text-red-800 border-red-200',
        border: 'border-red-300',
        bg: 'bg-red-50',
      };
    case 'HIGH':
      return {
        badge: 'bg-orange-100 text-orange-800 border-orange-200',
        border: 'border-orange-300',
        bg: 'bg-orange-50',
      };
    case 'MEDIUM':
      return {
        badge: 'bg-amber-100 text-amber-800 border-amber-200',
        border: 'border-amber-300',
        bg: 'bg-amber-50',
      };
    case 'LOW':
    default:
      return {
        badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
        border: 'border-emerald-200',
        bg: 'bg-emerald-50',
      };
  }
}

export function getPriorityStyles(
  priority: MitigationStrategy['priority']
): string {
  switch (priority) {
    case 'HIGH':
      return 'bg-red-100 text-red-800 border-red-200';
    case 'MEDIUM':
      return 'bg-amber-100 text-amber-800 border-amber-200';
    case 'LOW':
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

export function formatAnalyzedDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleString('en-MY', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function hasAnyIndicator(
  overdueTasks: number,
  missedMilestones: number,
  budgetOverrunAmount: number
): boolean {
  return overdueTasks > 0 || missedMilestones > 0 || budgetOverrunAmount > 0;
}