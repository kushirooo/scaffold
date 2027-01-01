import type { ProjectNotification } from '@/types/project';

/** Prefer the supplied MARS route (§15), keeping legacy tab routing for null links. */
export function getNotificationHref(
  type: ProjectNotification['type'],
  projectId: unknown,
  link?: string | null,
): string | null {
  if (typeof projectId !== 'string' || !projectId.trim()) return null;

  const id = encodeURIComponent(projectId.trim());
  if (id === '.' || id === '..') return null;
  if (link) {
    // Accept only a project tab or task in this notification's project.
    const project = `/projects/${id}`;
    if (typeof link !== 'string' || !link.startsWith(project)) return null;
    const suffix = link.slice(project.length);
    return /^(?:\?tab=(?:overview|budget|insights|analytics|history)|\/tasks\/[\w-]+)$/.test(suffix)
      ? link
      : null;
  }
  switch (type) {
    case 'PROJECT_ASSIGNED':
      return null;
    case 'BUDGET_ALERT':
    case 'EXPENSE_APPROVED':
    case 'EXPENSE_REJECTED':
      return `/projects/${id}?tab=budget`;
    case 'AI_SUMMARY_READY':
      return `/projects/${id}?tab=insights`;
    case 'DELAY_ANALYSIS_READY':
      return `/projects/${id}?tab=analytics`;
    default:
      return null;
  }
}

/** Keep linked notification clicks consistent: close the panel and mark unread items read. */
export function handleNotificationLinkClick(
  notification: Pick<ProjectNotification, 'id' | 'readAt'>,
  closePanel: () => void,
  markRead: (id: string) => void,
): void {
  closePanel();
  if (notification.readAt === null) markRead(notification.id);
}

interface NotificationReadCallbacks {
  onPendingChange: (id: string, pending: boolean) => void;
  onSuccess: (notification: ProjectNotification) => void;
  onError: (failure: unknown, id: string) => void;
}

/**
 * Tracks individual read requests independently. One pending notification never
 * blocks a different notification, and callers can merge each response by ID.
 */
export function createNotificationReadController(
  request: (id: string) => Promise<ProjectNotification>,
  callbacks: NotificationReadCallbacks,
) {
  const pending = new Set<string>();

  return {
    isPending(id: string): boolean {
      return pending.has(id);
    },
    async mark(id: string): Promise<void> {
      if (pending.has(id)) return;

      pending.add(id);
      callbacks.onPendingChange(id, true);
      try {
        callbacks.onSuccess(await request(id));
      } catch (failure) {
        callbacks.onError(failure, id);
      } finally {
        pending.delete(id);
        callbacks.onPendingChange(id, false);
      }
    },
  };
}
