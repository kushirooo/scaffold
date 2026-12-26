/**
 * One status-to-colour map for the whole app (decision C4).
 * Every badge, dot and highlight picks its tone here, so the same value
 * always has the same colour (e.g. Medium priority is always `info`).
 */
import type { EscalationStatus, AnswerStatus } from '@/types/assistant';
import type { HealthStatus } from '@/types/dashboard';
import type { DelaySeverity } from '@/types/delay-analysis';
import type { EquipmentStatus } from '@/types/equipment';
import type { BudgetAlertLevel, ExpenseStatus, ReadStatus } from '@/types/expenses';
import type { PolicyStatus } from '@/types/policy';
import type { ProjectStatus } from '@/types/project';
import type { TaskPriority, TaskStatus } from '@/types/task';

export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export const TASK_STATUS_TONE: Record<TaskStatus, Tone> = {
  PENDING: 'neutral',
  IN_PROGRESS: 'info',
  COMPLETED: 'success',
};

export const TASK_PRIORITY_TONE: Record<TaskPriority, Tone> = {
  LOW: 'neutral',
  MEDIUM: 'info',
  HIGH: 'warning',
  URGENT: 'danger',
};

export const PROJECT_STATUS_TONE: Record<ProjectStatus, Tone> = {
  Active: 'info',
  'On Hold': 'warning',
  Completed: 'success',
};

export const HEALTH_TONE: Record<HealthStatus, Tone> = {
  GREEN: 'success',
  YELLOW: 'warning',
  RED: 'danger',
};

export const EQUIPMENT_STATUS_TONE: Record<EquipmentStatus, Tone> = {
  AVAILABLE: 'success',
  IN_USE: 'info',
  MAINTENANCE: 'warning',
  DECOMMISSIONED: 'neutral',
};

export const ACCOUNT_STATUS_TONE: Record<'Active' | 'Inactive', Tone> = {
  Active: 'success',
  Inactive: 'neutral',
};

export const EXPENSE_STATUS_TONE: Record<ExpenseStatus, Tone> = {
  PENDING: 'warning',
  APPROVED: 'success',
  REJECTED: 'danger',
};

export const BUDGET_ALERT_TONE: Record<BudgetAlertLevel, Tone> = {
  NONE: 'success',
  BELOW_25: 'warning',
  BELOW_10: 'danger',
  EXHAUSTED: 'danger',
};

export const DELAY_SEVERITY_TONE: Record<DelaySeverity, Tone> = {
  CRITICAL: 'danger',
  HIGH: 'danger',
  MEDIUM: 'warning',
  LOW: 'neutral',
  NONE: 'success',
};

export const ESCALATION_STATUS_TONE: Record<EscalationStatus, Tone> = {
  OPEN: 'warning',
  ANSWERED: 'success',
};

export const ANSWER_STATUS_TONE: Record<AnswerStatus, Tone> = {
  ANSWERED: 'success',
  OUT_OF_SCOPE: 'neutral',
  AI_DISABLED: 'neutral',
  UNAVAILABLE: 'warning',
};

export const POLICY_STATUS_TONE: Record<PolicyStatus, Tone> = {
  DRAFT: 'neutral',
  PUBLISHED: 'success',
};

export const READ_STATUS_TONE: Record<ReadStatus, Tone> = {
  PENDING: 'info',
  DONE: 'success',
  FAILED: 'danger',
  SKIPPED: 'neutral',
};

/** Roles are labels, not states: always neutral. */
export const ROLE_TONE: Tone = 'neutral';

/** Literal class strings so Tailwind can see them. */
export const TONE_BADGE: Record<Tone, string> = {
  success: 'bg-success-fill text-success-text',
  warning: 'bg-warning-fill text-warning-text',
  danger: 'bg-danger-fill text-danger-text',
  info: 'bg-info-fill text-info-text',
  neutral: 'bg-neutral-fill text-neutral-text',
};

export const TONE_DOT: Record<Tone, string> = {
  success: 'bg-success-dot',
  warning: 'bg-warning-dot',
  danger: 'bg-danger-dot',
  info: 'bg-info-dot',
  neutral: 'bg-neutral-dot',
};

export const TONE_BOX: Record<Tone, string> = {
  success: 'border-success-edge bg-success-box text-success-text',
  warning: 'border-warning-edge bg-warning-box text-warning-text',
  danger: 'border-danger-edge bg-danger-box text-danger-text',
  info: 'border-info-edge bg-info-box text-info-text',
  neutral: 'border-neutral-edge bg-neutral-box text-neutral-text',
};

/** Text-only tone colours, e.g. an overdue count or a negative figure. */
export const TONE_TEXT: Record<Tone, string> = {
  success: 'text-success-text',
  warning: 'text-warning-text',
  danger: 'text-danger-text',
  info: 'text-info-text',
  neutral: 'text-muted',
};

/**
 * Categorical palette (not statuses): six distinct hues on the same 100/800
 * recipe as C4, for things like delay or expense categories.
 */
export const CATEGORY_BADGE = [
  'bg-amber-100 text-amber-800',
  'bg-violet-100 text-violet-800',
  'bg-sky-100 text-sky-800',
  'bg-red-100 text-red-800',
  'bg-emerald-100 text-emerald-800',
  'bg-slate-100 text-slate-700',
] as const;
