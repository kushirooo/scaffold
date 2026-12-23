import { AI_SOURCE_LABELS, type AnswerStatus, type ChatMessage } from '../types/assistant.ts';

export const ANSWER_STATUS_LABELS: Record<AnswerStatus, string> = {
  ANSWERED: 'Answered',
  OUT_OF_SCOPE: 'Not in the system',
  AI_DISABLED: 'Assistant not set up',
  UNAVAILABLE: 'Assistant unavailable',
};

export function getAssistantConversationHref(conversationId?: string | null): string {
  return conversationId
    ? `/assistant?conversationId=${encodeURIComponent(conversationId)}`
    : '/assistant';
}

export function getAssistantMessageMetadata(message: ChatMessage): string[] {
  const items: string[] = [];
  if (message.status) items.push(ANSWER_STATUS_LABELS[message.status]);
  if (message.source) items.push(AI_SOURCE_LABELS[message.source]);
  if (message.model) items.push(message.model);
  return items;
}
