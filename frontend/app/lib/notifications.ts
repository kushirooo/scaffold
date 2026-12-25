import type { ProjectNotification } from '@/types/project';

/** Map the notification kind to its contract destination. Empty or invalid IDs are inert. */
export function getNotificationHref(
  type: ProjectNotification['type'],
  projectId: unknown,
): string | null {
  if (typeof projectId !== 'string' || !projectId.trim()) return null;

  const id = encodeURIComponent(projectId.trim());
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
