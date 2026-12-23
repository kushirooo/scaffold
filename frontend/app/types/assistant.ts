import type { SystemRole } from './auth';

/** US12-owned source labels and citation types; independent of US10. */
export type AiSource = 'AI' | 'RULES';
export const AI_SOURCE_LABELS: Record<AiSource, string> = {
  AI: 'AI-generated',
  RULES: 'Generated without AI',
};
export type CitationType =
  | 'PROJECT' | 'TASK' | 'MILESTONE' | 'DELAY_LOG' | 'BUDGET' | 'EXPENSE'
  | 'RECEIPT' | 'POLICY' | 'POLICY_IMAGE' | 'ADMIN_REPLY';

export type AssistantUserRole = Extract<SystemRole, 'PROJECT_MANAGER' | 'WORKER'>;
export const MAX_ASSISTANT_QUESTION_LENGTH = 1000;

/** Assistant conversation roles returned by the US12 API. */
export type ChatRole = 'USER' | 'ASSISTANT' | 'ADMIN';

export type AnswerStatus =
  | 'ANSWERED'
  | 'OUT_OF_SCOPE'
  | 'AI_DISABLED'
  | 'UNAVAILABLE';

export type EscalationStatus = 'OPEN' | 'ANSWERED';
export type ConversationEscalationStatus = 'NONE' | EscalationStatus;

/** A server-validated source that the assistant answer can cite. */
export interface AssistantCitation {
  type: CitationType;
  id: string;
  label: string;
  projectId: string | null;
  policyId: string | null;
  attachmentId: string | null;
}

export interface MessageEscalation {
  id: string;
  status: EscalationStatus;
}

/** `status`, citations and source metadata are populated for ASSISTANT messages. */
export interface ChatMessage {
  id: string;
  conversationId: string;
  role: ChatRole;
  text: string;
  status: AnswerStatus | null;
  citations: AssistantCitation[];
  source: AiSource | null;
  model: string | null;
  authorName: string | null;
  escalation: MessageEscalation | null;
  createdAt: string;
}

export interface AssistantConversationSummary {
  id: string;
  title: string;
  lastMessageAt: string;
  messageCount: number;
  escalationStatus: ConversationEscalationStatus;
  /** Null unless a search query matched a message. */
  matchedText: string | null;
}

export interface AssistantConversation {
  id: string;
  title: string;
  createdAt: string;
  lastMessageAt: string;
  messages: ChatMessage[];
}

export interface AskAssistantInput {
  /** Omit to start a new conversation. */
  conversationId?: string;
  question: string;
}

export interface AskAssistantData {
  conversation: Pick<AssistantConversation, 'id' | 'title'>;
  question: ChatMessage;
  answer: ChatMessage;
}

export interface AskAssistantResponse {
  message: string;
  data: AskAssistantData;
}

export interface AssistantConversationListResponse {
  data: AssistantConversationSummary[];
}

export interface AssistantConversationResponse {
  data: AssistantConversation;
}

export interface EscalateAssistantMessageInput {
  note?: string;
}

export interface ReplyToEscalationInput {
  reply: string;
}

export interface Escalation {
  id: string;
  status: EscalationStatus;
  conversationId: string;
  messageId: string;
  askedBy: {
    id: string;
    name: string;
    role: SystemRole;
  };
  question: string;
  answer: string;
  answerStatus: AnswerStatus;
  citations: AssistantCitation[];
  note: string | null;
  reply: string | null;
  repliedByName: string | null;
  repliedAt: string | null;
  createdAt: string;
}

export interface EscalationListResponse {
  data: Escalation[];
}

export interface EscalationMutationResponse {
  message: string;
  data: Escalation;
}

/** Values accepted by `GET /assistant/conversations`. */
export interface AssistantConversationQuery {
  search?: string;
}

export interface EscalationQuery {
  status?: EscalationStatus;
}

/** Unwrapped operations shared by the real and mock assistant services. */
export interface AssistantService {
  ask(input: AskAssistantInput): Promise<AskAssistantData>;
  listConversations(query?: AssistantConversationQuery): Promise<AssistantConversationSummary[]>;
  getConversation(conversationId: string): Promise<AssistantConversation>;
  escalateMessage(messageId: string, input?: EscalateAssistantMessageInput): Promise<Escalation>;
  listEscalations(query?: EscalationQuery): Promise<Escalation[]>;
  replyToEscalation(escalationId: string, input: ReplyToEscalationInput): Promise<Escalation>;
}
