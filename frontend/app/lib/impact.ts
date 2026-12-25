import type { ImpactAction, ImpactStatus } from '@/types/impact';

export const MAX_IMPACT_FILES = 5;
export const MAX_IMPACT_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export const IMPACT_STATUS_LABELS: Record<ImpactStatus, string> = {
  PENDING: 'Waiting for verification',
  VERIFIED: 'Verified by Admin',
};

export const IMPACT_ACTION_LABELS: Record<ImpactAction, string> = {
  CREATED: 'Recorded',
  UPDATED: 'Edited',
  VERIFIED: 'Verified',
  UNVERIFIED: 'Verification removed',
  DELETED: 'Deleted',
  FILE_ADDED: 'File added',
  FILE_REMOVED: 'File removed',
};

export const PUBLIC_ACTOR_ROLE_LABELS: Record<string, string> = {
  ADMIN: 'Admin',
  PROJECT_MANAGER: 'Project manager',
};

export function getImpactStatusStyles(status: ImpactStatus): string {
  switch (status) {
    case 'VERIFIED':
      return 'border-emerald-200 bg-emerald-50 text-emerald-800';
    case 'PENDING':
    default:
      return 'border-amber-200 bg-amber-50 text-amber-800';
  }
}

export function formatImpactDate(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * Formats a timeline label like "Jan 2024: Helped 50 students" (US15 AC5).
 */
export function formatImpactTimelineLabel(
  occurredOn: string,
  title: string
): string {
  const date = new Date(occurredOn);
  if (Number.isNaN(date.getTime())) return title;
  const monthYear = date.toLocaleDateString('en-GB', {
    month: 'short',
    year: 'numeric',
  });
  return `${monthYear}: ${title}`;
}

/**
 * Formats a verified badge line like "Verified by Admin · 1 Dec 2026".
 */
export function formatImpactStatusLine(
  status: ImpactStatus,
  verifiedAt?: string | null
): string {
  if (status === 'VERIFIED') {
    const formatted = formatImpactDate(verifiedAt);
    return formatted === '—'
      ? 'Verified by Admin'
      : `Verified by Admin · ${formatted}`;
  }
  return IMPACT_STATUS_LABELS.PENDING;
}

export function formatFundsRaised(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return '—';
  return `RM ${amount.toLocaleString('en-MY', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export function formatActorRoleLabel(role: string): string {
  return PUBLIC_ACTOR_ROLE_LABELS[role] ?? role;
}

export function getPublicFileUrl(
  attachmentId: string,
  baseUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001'
): string {
  return `${baseUrl.replace(/\/+$/, '')}/public/files/${attachmentId}`;
}