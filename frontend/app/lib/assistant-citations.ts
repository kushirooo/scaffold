import type { SystemRole } from '../types/auth';
import type { AssistantCitation } from '../types/assistant';

export type AssistantCitationDestination =
  | { kind: 'route'; href: string }
  | { kind: 'attachment'; attachmentId: string; policyHref?: string }
  | { kind: 'info' }
  | null;

const safeId = (value: string | null | undefined): string | null => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
};

/** Resolve the Sprint 3 citation route without guessing when required IDs are absent. */
export function getAssistantCitationDestination(
  citation: AssistantCitation,
  role: SystemRole,
): AssistantCitationDestination {
  if (role === 'VIEWER') return null;
  if (role === 'ADMIN' && [
    'PROJECT', 'TASK', 'MILESTONE', 'DELAY_LOG', 'BUDGET', 'EXPENSE', 'RECEIPT', 'ADMIN_REPLY',
  ].includes(citation.type)) return null;
  const projectId = safeId(citation.projectId);
  const policyId = safeId(citation.policyId);
  const attachmentId = safeId(citation.attachmentId);
  const id = safeId(citation.id);
  const projectPath = projectId ? `/projects/${encodeURIComponent(projectId)}` : null;

  switch (citation.type) {
    case 'PROJECT':
      return projectPath ? { kind: 'route', href: projectPath } : null;
    case 'TASK':
      return projectPath && id
        ? { kind: 'route', href: `${projectPath}/tasks/${encodeURIComponent(id)}` }
        : null;
    case 'MILESTONE':
      return projectPath ? { kind: 'route', href: projectPath } : null;
    case 'DELAY_LOG':
      return projectPath ? { kind: 'route', href: `${projectPath}?tab=history` } : null;
    case 'BUDGET':
    case 'EXPENSE':
      return role === 'PROJECT_MANAGER' && projectPath
        ? { kind: 'route', href: `${projectPath}?tab=budget` }
        : null;
    case 'RECEIPT':
      return role === 'PROJECT_MANAGER' && attachmentId
        ? { kind: 'attachment', attachmentId }
        : null;
    case 'POLICY':
      return policyId
        ? { kind: 'route', href: `/policies/${encodeURIComponent(policyId)}` }
        : null;
    case 'POLICY_IMAGE':
      return policyId && attachmentId
        ? {
            kind: 'attachment',
            attachmentId,
            policyHref: `/policies/${encodeURIComponent(policyId)}`,
          }
        : null;
    case 'ADMIN_REPLY':
      return id && (role === 'PROJECT_MANAGER' || role === 'WORKER')
        ? { kind: 'route', href: `/assistant?conversationId=${encodeURIComponent(id)}` }
        : null;
    case 'SYSTEM_GUIDE':
      return role === 'PROJECT_MANAGER' || role === 'WORKER'
        ? { kind: 'info' }
        : null;
    default:
      return null;
  }
}

