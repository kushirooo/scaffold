import type { AiDigestItem } from '@/types/ai-summary';

/**
 * Latest digest item per project, newest first, at most ten projects. The
 * backend already applies the seven-day window with its own clock (§12.4), so
 * no time filter runs here.
 */
export function latestEligibleAiDigestItems(
  items: AiDigestItem[],
): AiDigestItem[] {
  const mostRecent = new Map<string, AiDigestItem>();

  for (const item of items) {
    const timestamp = Date.parse(item.summary.generatedAt);
    if (!Number.isFinite(timestamp)) continue;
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
