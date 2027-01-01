import { apiRequest } from '../lib/api.ts';
import { validatePublicUpdates } from '../lib/stakeholder-updates.ts';
import type { ApiMutationResponse, ApiReadResponse } from '../types/task';
import type {
  MilestoneShare,
  MilestoneShareReview,
  MilestoneShareStatus,
  ProgressUpdate,
  ShareDetails,
} from '../types/stakeholder-updates';

async function list<T>(path: string) {
  const { data } = await apiRequest<ApiReadResponse<T[]>>(path);
  return data;
}

export function fetchProjectShares(projectId: string) {
  return list<MilestoneShare>(`/projects/${encodeURIComponent(projectId)}/milestone-shares`);
}

export function shareMilestone(milestoneId: string, details: ShareDetails) {
  return apiRequest<ApiMutationResponse<MilestoneShare>>(
    `/milestones/${encodeURIComponent(milestoneId)}/share`,
    {
      method: 'PUT',
      body: JSON.stringify({
        nextAction: details.nextAction?.trim() || null,
        responsibleId: details.responsibleId || null,
      }),
    },
  );
}

export function withdrawShare(milestoneId: string) {
  return apiRequest<ApiMutationResponse<{ milestoneId: string }>>(
    `/milestones/${encodeURIComponent(milestoneId)}/share`,
    { method: 'DELETE' },
  );
}

export function fetchShareQueue(status: MilestoneShareStatus) {
  return list<MilestoneShareReview>(`/milestone-shares?status=${status}`);
}

// Always send the version the reviewer actually saw.
export function decideShare(
  share: Pick<MilestoneShareReview, 'milestoneId' | 'updatedAt'>,
  decision: { action: 'approve' } | { action: 'reject'; reason: string },
) {
  const expectedUpdatedAt = share.updatedAt;
  return apiRequest<ApiMutationResponse<MilestoneShareReview>>(
    `/milestone-shares/${encodeURIComponent(share.milestoneId)}/${decision.action}`,
    {
      method: 'POST',
      body: JSON.stringify(decision.action === 'approve'
        ? { expectedUpdatedAt }
        : { expectedUpdatedAt, reason: decision.reason.trim() }),
    },
  );
}

export function fetchProgressUpdates(projectId?: string) {
  const query = projectId ? `?projectId=${encodeURIComponent(projectId)}` : '';
  return list<ProgressUpdate>(`/progress-updates${query}`);
}

export function setUpdatePinned(updateId: string, pinned: boolean) {
  return apiRequest<ApiMutationResponse<ProgressUpdate>>(
    `/progress-updates/${encodeURIComponent(updateId)}/pin`,
    { method: pinned ? 'POST' : 'DELETE' },
  );
}

// §10.10 is independent of the session. Never build this feed from staff data.
export async function fetchPublicUpdates(signal?: AbortSignal) {
  const { data } = await apiRequest<ApiReadResponse<unknown>>('/public/progress-updates', { signal });
  return validatePublicUpdates(data);
}
