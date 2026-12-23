import { apiRequest } from '../lib/api.ts';
import type {
  AskAssistantData,
  AskAssistantInput,
  AskAssistantResponse,
  AssistantConversation,
  AssistantConversationListResponse,
  AssistantConversationQuery,
  AssistantConversationResponse,
  AssistantService,
  EscalateAssistantMessageInput,
  Escalation,
  EscalationListResponse,
  EscalationMutationResponse,
  EscalationQuery,
  ReplyToEscalationInput,
} from '../types/assistant';

export type AssistantApiRequest = <T>(path: string, init?: RequestInit) => Promise<T>;

export function createAssistantApiService(request: AssistantApiRequest): AssistantService {
  return {
    async ask(input: AskAssistantInput): Promise<AskAssistantData> {
      const response = await request<AskAssistantResponse>('/assistant/messages', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      return response.data;
    },

    async listConversations(query: AssistantConversationQuery = {}) {
      const params = new URLSearchParams();
      if (query.search) params.set('search', query.search);
      const suffix = params.size ? `?${params.toString()}` : '';
      const response = await request<AssistantConversationListResponse>(`/assistant/conversations${suffix}`);
      return response.data;
    },

    async getConversation(conversationId: string): Promise<AssistantConversation> {
      const response = await request<AssistantConversationResponse>(`/assistant/conversations/${encodeURIComponent(conversationId)}`);
      return response.data;
    },

    async escalateMessage(messageId: string, input: EscalateAssistantMessageInput = {}): Promise<Escalation> {
      const response = await request<EscalationMutationResponse>(`/assistant/messages/${encodeURIComponent(messageId)}/escalate`, {
        method: 'POST',
        body: JSON.stringify(input),
      });
      return response.data;
    },

    async listEscalations(query: EscalationQuery = {}): Promise<Escalation[]> {
      const params = new URLSearchParams();
      if (query.status) params.set('status', query.status);
      const suffix = params.size ? `?${params.toString()}` : '';
      const response = await request<EscalationListResponse>(`/assistant/escalations${suffix}`);
      return response.data;
    },

    async replyToEscalation(escalationId: string, input: ReplyToEscalationInput): Promise<Escalation> {
      const response = await request<EscalationMutationResponse>(`/assistant/escalations/${encodeURIComponent(escalationId)}/reply`, {
        method: 'POST',
        body: JSON.stringify(input),
      });
      return response.data;
    },
  };
}

export const apiAssistantService = createAssistantApiService(apiRequest);

