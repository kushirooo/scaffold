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

function errorCode(failure: unknown): string | null {
  return failure && typeof failure === 'object' && 'code' in failure && typeof failure.code === 'string' ? failure.code : null;
}

/** What the escalation dialog shows after a failed escalation (contract 14.4). The server's message is shown as received (17). */
export function describeEscalateFailure(failure: unknown): { message: string; alreadyEscalated: boolean } {
  const message = failure instanceof Error ? failure.message : 'The answer could not be escalated.';
  return { message, alreadyEscalated: errorCode(failure) === 'ALREADY_ESCALATED' };
}

/** What the escalation detail shows after a failed reply (contract 14.6). The server's message is shown as received (17). */
export function describeReplyFailure(failure: unknown): { message: string; closed: boolean } {
  const message = failure instanceof Error ? failure.message : 'Reply could not be sent.';
  return { message, closed: errorCode(failure) === 'ESCALATION_CLOSED' };
}
