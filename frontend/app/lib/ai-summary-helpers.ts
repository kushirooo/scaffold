import type { AiDigestItem } from '@/types/ai-summary';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Latest digest item per project, limited to the previous seven days and ten
 * projects. The backend filters by its own clock, so a later timestamp is kept.
 */
export function latestEligibleAiDigestItems(
  items: AiDigestItem[],
  now: number,
): AiDigestItem[] {
  const cutoff = now - SEVEN_DAYS_MS;
  const mostRecent = new Map<string, AiDigestItem>();

  for (const item of items) {
    const timestamp = Date.parse(item.summary.generatedAt);
    if (!Number.isFinite(timestamp) || timestamp < cutoff) continue;
    const previous = mostRecent.get(item.projectId);
    if (!previous || Date.parse(previous.summary.generatedAt) < timestamp) {
      mostRecent.set(item.projectId, item);
    }
  }

  return [...mostRecent.values()]
    .sort(
      (a, b) =>
        Date.parse(b.summary.generatedAt) - Date.parse(a.summary.generatedAt),
    )
    .slice(0, 10);
}

/** US10 project insights are available only to that project's owning PM. */
export function canAccessProjectAiInsights(
  role: string | undefined,
  userId: string | undefined,
  projectOwnerId: string | undefined,
): boolean {
  return role === 'PROJECT_MANAGER' && Boolean(userId && projectOwnerId === userId);
}

/** The server's 429 message explains the limit; do not append a retry hint. */
export function shouldShowAiSummaryRetryHint(status: number | null): boolean {
  return status !== 429;
}
