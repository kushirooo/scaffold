import { apiRequest } from '../lib/api.ts';
import type {
  AddPolicyImageInput,
  CreatePolicyInput,
  Policy,
  PolicyImage,
  PolicyImageMutationResponse,
  PolicyImageRemovalResponse,
  PolicyListItem,
  PolicyListQuery,
  PolicyListResponse,
  PolicyMutationResponse,
  PolicyResponse,
  PolicyService,
  UpdatePolicyInput,
} from '../types/policy';

export type PolicyApiRequest = <T>(path: string, init?: RequestInit) => Promise<T>;

export function createPolicyApiService(request: PolicyApiRequest): PolicyService {
  return {
    async listPolicies(query: PolicyListQuery = {}): Promise<PolicyListItem[]> {
      const params = new URLSearchParams();
      if (query.search) params.set('search', query.search);
      if (query.category) params.set('category', query.category);
      if (query.status) params.set('status', query.status);
      const suffix = params.size ? `?${params.toString()}` : '';
      const response = await request<PolicyListResponse>(`/policies${suffix}`);
      return response.data;
    },

    async getPolicy(policyId: string): Promise<Policy> {
      const response = await request<PolicyResponse>(`/policies/${encodeURIComponent(policyId)}`);
      return response.data;
    },

    async createPolicy(input: CreatePolicyInput): Promise<Policy> {
      const response = await request<PolicyMutationResponse>('/policies', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      return response.data;
    },

    async updatePolicy(policyId: string, input: UpdatePolicyInput): Promise<Policy> {
      const response = await request<PolicyMutationResponse>(`/policies/${encodeURIComponent(policyId)}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
      });
      return response.data;
    },

    async addImage(policyId: string, input: AddPolicyImageInput): Promise<PolicyImage> {
      const form = new FormData();
      form.append('file', input.file);
      if (input.caption !== undefined) form.append('caption', input.caption);
      const response = await request<PolicyImageMutationResponse>(`/policies/${encodeURIComponent(policyId)}/images`, {
        method: 'POST',
        body: form,
      });
      return response.data;
    },

    async removeImage(policyId: string, attachmentId: string): Promise<{ id: string }> {
      const response = await request<PolicyImageRemovalResponse>(
        `/policies/${encodeURIComponent(policyId)}/images/${encodeURIComponent(attachmentId)}`,
        { method: 'DELETE' },
      );
      return response.data;
    },
  };
}

/** Real API wrapper, retained separately from the mock service and not selected by Stage 6 UI. */
export const apiPolicyService = createPolicyApiService(apiRequest);

