/** Contract-shaped US12 demo fixtures. All mock answers are prewritten RULES samples. */

import {
  MAX_ASSISTANT_QUESTION_LENGTH,
} from '../types/assistant.ts';
import type {
  AnswerStatus,
  AskAssistantData,
  AssistantUserRole,
  AssistantConversationResponse,
  AssistantConversationListResponse,
  ChatMessage,
  AssistantConversation,
  AssistantConversationSummary,
  EscalationListResponse,
  AssistantService,
  Escalation,
  EscalationStatus,
  EscalationQuery,
  EscalateAssistantMessageInput,
  ReplyToEscalationInput,
} from '../types/assistant';
import type { SystemRole } from '../types/auth';

const PM_PROJECT_ID = '7d1c0a52-3b8e-4f6a-9c21-5e4a8b7f1d30';
const WORKER_PROJECT_ID = '8e2d1b43-4c9f-4a61-b824-6f5c3d7e9a10';
const SAFETY_POLICY_ID = '9f3e2c1d-5b7a-4d8e-9c1f-6a3b2d4e5f70';

const pmBudgetCitation = {
  type: 'BUDGET',
  id: 'b0d1e2f3-a4b5-46c7-8d9e-0f1a2b3c4d5e',
  label: 'Taman Melati School Block B · budget summary',
  projectId: PM_PROJECT_ID,
  policyId: null,
  attachmentId: null,
} as const;

const pmTaskCitation = { type: 'TASK', id: 'pm-sample-task-01', label: 'Taman Melati School Block B · task progress', projectId: PM_PROJECT_ID, policyId: null, attachmentId: null } as const;
const pmMilestoneCitation = { type: 'MILESTONE', id: 'pm-sample-milestone-01', label: 'Taman Melati School Block B · milestone update', projectId: PM_PROJECT_ID, policyId: null, attachmentId: null } as const;
const pmDelayCitation = { type: 'DELAY_LOG', id: 'pm-sample-delay-01', label: 'Taman Melati School Block B · delay log', projectId: PM_PROJECT_ID, policyId: null, attachmentId: null } as const;

const pmExpenseCitation = {
  type: 'EXPENSE',
  id: 'c1e2f3a4-b5c6-47d8-9e0f-1a2b3c4d5e6f',
  label: 'Taman Melati School Block B · expense "Steel delivery"',
  projectId: PM_PROJECT_ID,
  policyId: null,
  attachmentId: null,
} as const;

const pmReceiptCitation = {
  type: 'RECEIPT',
  id: 'd2f3a4b5-c6d7-48e9-0f1a-2b3c4d5e6f70',
  label: 'Receipt: Steel delivery (18 Dec 2026)',
  projectId: PM_PROJECT_ID,
  policyId: null,
  attachmentId: 'e3a4b5c6-d7e8-490f-1a2b-3c4d5e6f7081',
} as const;

const workerTaskCitation = {
  type: 'TASK',
  id: 'f4b5c6d7-e8f9-401a-2b3c-4d5e6f708192',
  label: 'Johor Bahru Community Clinic · task "Prepare access route"',
  projectId: WORKER_PROJECT_ID,
  policyId: null,
  attachmentId: null,
} as const;

const workerDelayCitation = {
  type: 'DELAY_LOG',
  id: 'a5c6d7e8-f901-4a2b-3c4d-5e6f708192a3',
  label: 'Johor Bahru Community Clinic · delay log "Access route inspection"',
  projectId: WORKER_PROJECT_ID,
  policyId: null,
  attachmentId: null,
} as const;

const workerPolicyCitation = {
  type: 'POLICY',
  id: SAFETY_POLICY_ID,
  label: 'Site Safety Policy §2',
  projectId: null,
  policyId: SAFETY_POLICY_ID,
  attachmentId: null,
} as const;

const pmConversationId = 'b6d7e8f9-012a-4b3c-8d5e-6f708192a3b4';
const workerConversationId = 'c7e8f901-2a3b-4c5d-9e6f-708192a3b4c5';
const pmSampleEscalationId = '234c5d6e-7f80-4192-b34c-5d6e7f8091a2';

export const MOCK_PM_ASSISTANT_CONVERSATION_RESPONSE: AssistantConversationResponse = {
  data: {
    id: pmConversationId,
    title: 'Review the steel delivery budget impact',
    createdAt: '2026-12-18T08:20:00.000Z',
    lastMessageAt: '2026-12-18T08:22:00.000Z',
    messages: [
      {
        id: 'd8f9012a-3b4c-4d5e-8f70-8192a3b4c5d6',
        conversationId: pmConversationId,
        role: 'USER',
        text: 'What should I review for the latest steel delivery expense?',
        status: null,
        citations: [],
        source: null,
        model: null,
        authorName: null,
        escalation: null,
        createdAt: '2026-12-18T08:20:00.000Z',
      },
      {
        id: 'e9012a3b-4c5d-4e6f-9012-a3b4c5d6e7f8',
        conversationId: pmConversationId,
        role: 'ASSISTANT',
        text: 'Review the steel delivery expense against the current project budget and its attached receipt. The cited records are sample data for this demo.',
        status: 'ANSWERED',
        citations: [pmBudgetCitation, pmExpenseCitation, pmReceiptCitation],
        source: 'RULES',
        model: null,
        authorName: null,
        escalation: { id: pmSampleEscalationId, status: 'ANSWERED' },
        createdAt: '2026-12-18T08:20:04.000Z',
      },
      {
        id: '345d6e7f-8091-42a3-c45d-6e7f8091a2b3',
        conversationId: pmConversationId,
        role: 'ADMIN',
        text: 'The receipt and budget summary are the relevant sample records to review. This is a predefined demo reply.',
        status: null,
        citations: [],
        source: null,
        model: null,
        authorName: 'Sample Admin',
        escalation: null,
        createdAt: '2026-12-18T08:22:00.000Z',
      },
    ],
  },
};

export const MOCK_WORKER_ASSISTANT_CONVERSATION_RESPONSE: AssistantConversationResponse = {
  data: {
    id: workerConversationId,
    title: 'Prepare the access route for inspection',
    createdAt: '2026-12-19T01:10:00.000Z',
    lastMessageAt: '2026-12-19T01:10:03.000Z',
    messages: [
      {
        id: 'f012a3b4-c5d6-4e7f-8012-a3b4c5d6e7f9',
        conversationId: workerConversationId,
        role: 'USER',
        text: 'What is still needed before the access route inspection?',
        status: null,
        citations: [],
        source: null,
        model: null,
        authorName: null,
        escalation: null,
        createdAt: '2026-12-19T01:10:00.000Z',
      },
      {
        id: '012a3b4c-5d6e-4f80-912a-3b4c5d6e7f80',
        conversationId: workerConversationId,
        role: 'ASSISTANT',
        text: 'The access route preparation task is still in progress. Check the latest delay log and the published Site Safety Policy before the inspection. These are sample project details.',
        status: 'ANSWERED',
        citations: [workerTaskCitation, workerDelayCitation, workerPolicyCitation],
        source: 'RULES',
        model: null,
        authorName: null,
        escalation: { id: '123b4c5d-6e7f-4081-a23b-4c5d6e7f8091', status: 'OPEN' },
        createdAt: '2026-12-19T01:10:03.000Z',
      },
    ],
  },
};

export const MOCK_PM_CONVERSATION_LIST_RESPONSE: AssistantConversationListResponse = {
  data: [
    {
      id: pmConversationId,
      title: 'Review the steel delivery budget impact',
      lastMessageAt: '2026-12-18T08:22:00.000Z',
      messageCount: 3,
      escalationStatus: 'ANSWERED',
      matchedText: null,
    },
  ],
};

export const MOCK_WORKER_CONVERSATION_LIST_RESPONSE: AssistantConversationListResponse = {
  data: [
    {
      id: workerConversationId,
      title: 'Prepare the access route for inspection',
      lastMessageAt: '2026-12-19T01:10:03.000Z',
      messageCount: 2,
      escalationStatus: 'OPEN',
      matchedText: null,
    },
  ],
};

export const MOCK_ESCALATIONS_RESPONSE: EscalationListResponse = {
  data: [
    {
      id: '123b4c5d-6e7f-4081-a23b-4c5d6e7f8091',
      status: 'OPEN',
      conversationId: workerConversationId,
      messageId: '012a3b4c-5d6e-4f80-912a-3b4c5d6e7f80',
      askedBy: { id: '456e7f80-91a2-43b4-d56e-7f8091a2b3c4', name: 'Amir Hakim', role: 'WORKER' },
      question: 'What is still needed before the access route inspection?',
      answer: 'The access route preparation task is still in progress. Check the latest delay log before the inspection. These are sample project details.',
      answerStatus: 'ANSWERED',
      citations: [workerTaskCitation, workerDelayCitation, workerPolicyCitation],
      note: 'Please confirm the inspection steps before the team proceeds.',
      reply: null,
      repliedByName: null,
      repliedAt: null,
      createdAt: '2026-12-19T01:12:00.000Z',
    },
    {
      id: pmSampleEscalationId,
      status: 'ANSWERED',
      conversationId: pmConversationId,
      messageId: 'e9012a3b-4c5d-4e6f-9012-a3b4c5d6e7f8',
      askedBy: { id: 'demo-pm', name: 'Mira Aisyah', role: 'PROJECT_MANAGER' },
      question: 'What should I review for the latest steel delivery expense?',
      answer: 'Review the steel delivery expense against the current project budget and its attached receipt. The cited records are sample data for this demo.',
      answerStatus: 'ANSWERED',
      citations: [pmBudgetCitation, pmExpenseCitation, pmReceiptCitation],
      note: 'Please confirm which records should be checked.',
      reply: 'The receipt and budget summary are the relevant sample records to review. This is a predefined demo reply.',
      repliedByName: 'Sample Admin',
      repliedAt: '2026-12-18T08:22:00.000Z',
      createdAt: '2026-12-18T08:21:00.000Z',
    },
  ],
};

const OUT_OF_SCOPE_TEXT =
  "I can only answer from your projects and the company policies in this system, and I couldn't find this there. You can send the question to an admin.";
const AI_DISABLED_TEXT = "The assistant isn't set up yet. You can send your question to an admin.";
const UNAVAILABLE_TEXT = "The assistant can't answer right now. Try again later, or send the question to an admin.";
const MAX_CONVERSATIONS = 100;
const MAX_CONVERSATION_MESSAGES = 500;
const MAX_MATCHED_EXCERPT_LENGTH = 160;

const mockConversations = new Map<string, { role: AssistantUserRole; conversation: AssistantConversation }>();
const mockEscalations = new Map<string, Escalation>(
  MOCK_ESCALATIONS_RESPONSE.data.map((item) => [item.id, structuredClone(item)]),
);

export class AssistantMockError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = 'AssistantMockError';
    this.code = code;
    this.status = status;
  }
}

/** A predefined receipt fixture for the PM-only demo citation. */
export async function getMockAssistantReceiptBlob(attachmentId: string, role: SystemRole): Promise<Blob> {
  if (role !== 'PROJECT_MANAGER' || attachmentId !== pmReceiptCitation.attachmentId) {
    throw new AssistantMockError('Receipt not found.', 'NOT_FOUND', 404);
  }
  return new Blob([
    'SAMPLE RECEIPT\n\nSteel delivery\nDate: 18 Dec 2026\nAmount: RM 12,400.00\n\nThis is predefined demo information, not a real project record.',
  ], { type: 'text/plain' });
}

function seedConversation(role: AssistantUserRole, conversation: AssistantConversation): void {
  mockConversations.set(conversation.id, { role, conversation: structuredClone(conversation) });
}

seedConversation('PROJECT_MANAGER', MOCK_PM_ASSISTANT_CONVERSATION_RESPONSE.data);
seedConversation('WORKER', MOCK_WORKER_ASSISTANT_CONVERSATION_RESPONSE.data);

function makeExcerpt(text: string, query: string): string {
  const excerpt = text.trim();
  if (excerpt.length <= MAX_MATCHED_EXCERPT_LENGTH) return excerpt;
  const matchAt = excerpt.toLowerCase().indexOf(query.toLowerCase());
  const start = Math.max(0, Math.min(matchAt - 48, excerpt.length - (MAX_MATCHED_EXCERPT_LENGTH - 1)));
  const prefix = start > 0 ? '…' : '';
  const suffixLength = start + MAX_MATCHED_EXCERPT_LENGTH - 1 < excerpt.length ? 1 : 0;
  const contentLength = MAX_MATCHED_EXCERPT_LENGTH - prefix.length - suffixLength;
  const end = Math.min(excerpt.length, start + contentLength);
  return `${prefix}${excerpt.slice(start, end).trim()}${end < excerpt.length ? '…' : ''}`;
}

/** Search a role's own sample conversations by title and message content. */
export async function listMockAssistantConversations(
  role: AssistantUserRole,
  search?: string,
): Promise<AssistantConversationSummary[]> {
  const query = search?.trim() ?? '';
  if (query && (query.length < 2 || query.length > 100)) {
    throw new Error('Search must be between 2 and 100 characters.');
  }

  const normalizedQuery = query.toLowerCase();
  const summaries = [...mockConversations.values()]
    .filter(({ role: ownerRole }) => ownerRole === role)
    .map(({ conversation }): AssistantConversationSummary => {
      const newestEscalation = [...mockEscalations.values()]
        .filter((item) => item.conversationId === conversation.id)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
      const matchedMessage = normalizedQuery
        ? conversation.messages.find((message) => message.text.toLowerCase().includes(normalizedQuery))
        : undefined;
      const titleMatches = normalizedQuery && conversation.title.toLowerCase().includes(normalizedQuery);
      return {
        id: conversation.id,
        title: conversation.title,
        lastMessageAt: conversation.lastMessageAt,
        messageCount: conversation.messages.length,
        escalationStatus: newestEscalation?.status ?? 'NONE',
        matchedText: normalizedQuery && !titleMatches && matchedMessage
          ? makeExcerpt(matchedMessage.text, query)
          : null,
      };
    })
    .filter((summary) => !normalizedQuery || summary.title.toLowerCase().includes(normalizedQuery) || summary.matchedText !== null)
    .sort((a, b) => Date.parse(b.lastMessageAt) - Date.parse(a.lastMessageAt));

  return summaries.slice(0, MAX_CONVERSATIONS);
}

/** Load a role-owned sample conversation, with messages oldest first. */
export async function getMockAssistantConversation(
  role: AssistantUserRole,
  conversationId: string,
): Promise<AssistantConversation> {
  const record = mockConversations.get(conversationId);
  if (!record || record.role !== role) throw new Error('Conversation not found.');
  return structuredClone({
    ...record.conversation,
    messages: [...record.conversation.messages]
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
      .slice(0, MAX_CONVERSATION_MESSAGES),
  });
}

function getMockAnswerStatus(
  question: string,
  role: AssistantUserRole,
): AnswerStatus {
  const normalized = question.toLowerCase();
  if (/\b(ai disabled|assistant disabled|not set up|is ai enabled)\b/.test(normalized)) {
    return 'AI_DISABLED';
  }
  if (/\b(unavailable|service down|server down|try later)\b/.test(normalized)) {
    return 'UNAVAILABLE';
  }
  if ((role === 'WORKER' && /\b(budget|expenses?|receipts?|costs?|spending)\b/.test(normalized)) || /\b(weather|football|movie|capital of|stock price)\b/.test(normalized)) return 'OUT_OF_SCOPE';
  if (/^(hello|hi|hey|good morning|good afternoon)[!.?\s]*$/i.test(question.trim())) return 'ANSWERED';
  return /\b(task|tasks|progress|completed|completion|work status|milestone|milestones|budget|expense|expenses|receipt|receipts|cost|spending|delay|delays|overdue|late|schedule|behind|policy|policies|safety|guideline|procedure|project|overview|activity|status|summary|inspection|site)\b/.test(normalized) ? 'ANSWERED' : 'OUT_OF_SCOPE';
}

function getMockAnswer(question: string, role: AssistantUserRole, status: AnswerStatus): { text: string; citations: ChatMessage['citations'] } {
  if (status !== 'ANSWERED') return { text: status === 'OUT_OF_SCOPE' ? OUT_OF_SCOPE_TEXT : status === 'AI_DISABLED' ? AI_DISABLED_TEXT : UNAVAILABLE_TEXT, citations: [] };
  const q = question.toLowerCase();
  if (/^(hello|hi|hey|good morning|good afternoon)[!.?\s]*$/i.test(question.trim())) return { text: 'Hello! I can help with sample project tasks, milestones, delays, and published company policies. What would you like to know?', citations: [] };
  if (role === 'WORKER' && /\b(budget|expenses?|receipts?|costs?|spending)\b/.test(q)) return { text: 'I can’t provide financial information. I can help with tasks, milestones, delays, and company policies.', citations: [] };
  if (/\b(task|tasks|progress|completed|completion|work status)\b/.test(q)) return { text: role === 'WORKER' ? 'The access route preparation task is in progress. Check the published Site Safety Policy before the inspection.' : 'The access route preparation task is in progress; review its current owner and due date to confirm the next step.', citations: role === 'WORKER' ? [workerTaskCitation, workerPolicyCitation] : [pmTaskCitation] };
  if (/\b(milestone|milestones)\b/.test(q)) return { text: 'The sample milestone is approaching its target date. Review the latest completion status with the project team.', citations: [pmMilestoneCitation] };
  if (/\b(budget|expense|expenses|receipt|receipts|cost|spending)\b/.test(q)) return { text: 'The sample steel delivery expense is recorded against the project budget. Review the expense entry and receipt together.', citations: [pmBudgetCitation, pmExpenseCitation, pmReceiptCitation] };
  if (/\b(delay|delays|overdue|late|schedule|behind)\b/.test(q)) return { text: 'The sample access route inspection has a schedule delay. Confirm the remaining preparation work and revised inspection timing.', citations: role === 'WORKER' ? [workerTaskCitation, workerDelayCitation] : [pmDelayCitation, pmTaskCitation] };
  if (/\b(policy|policies|safety|guideline|procedure)\b/.test(q)) return { text: 'The published Site Safety Policy says to wear required protective equipment and report damaged equipment before entering the work area.', citations: [workerPolicyCitation] };
  if (/\b(project|overview|activity|status|summary)\b/.test(q)) return { text: 'Sample project activity includes ongoing task preparation, milestone tracking, and an inspection schedule update.', citations: role === 'WORKER' ? [workerTaskCitation, workerDelayCitation] : [pmTaskCitation, pmMilestoneCitation, pmDelayCitation] };
  return { text: OUT_OF_SCOPE_TEXT, citations: [] };
}

function getConversationTitle(question: string): string {
  const title = question.slice(0, 60);
  if (question.length <= 60) return title;
  const wordBoundary = title.lastIndexOf(' ');
  return wordBoundary > 0 ? title.slice(0, wordBoundary) : title;
}

/** Return a canned, role-specific response without contacting any AI provider. */
export async function askMockAssistant(
  question: string,
  role: AssistantUserRole,
  conversationId?: string,
  delayMs = 350,
): Promise<AskAssistantData> {
  if (!question.trim()) throw new Error('Enter a question.');
  if (question.length > MAX_ASSISTANT_QUESTION_LENGTH) {
    throw new Error('Questions must be 1,000 characters or fewer.');
  }
  if (delayMs > 0) {
    await new Promise<void>((resolve) => setTimeout(resolve, delayMs));
  }

  const isPm = role === 'PROJECT_MANAGER';
  const sample = isPm
    ? MOCK_PM_ASSISTANT_CONVERSATION_RESPONSE.data
    : MOCK_WORKER_ASSISTANT_CONVERSATION_RESPONSE.data;
  const sampleAnswer = sample.messages.find((message) => message.role === 'ASSISTANT');
  if (!sampleAnswer) throw new Error('The sample assistant answer is unavailable.');

  const status = getMockAnswerStatus(question, role);
  const now = new Date();
  const conversationIdForReply = conversationId ?? crypto.randomUUID();
  const questionId = crypto.randomUUID();
  const answerId = crypto.randomUUID();
  const createdAt = now.toISOString();
  const selectedAnswer = getMockAnswer(question, role, status);

  const userMessage: ChatMessage = {
    id: questionId,
    conversationId: conversationIdForReply,
    role: 'USER',
    text: question,
    status: null,
    citations: [],
    source: null,
    model: null,
    authorName: null,
    escalation: null,
    createdAt,
  };
  const assistantMessage: ChatMessage = {
    ...sampleAnswer,
    id: answerId,
    conversationId: conversationIdForReply,
    text: selectedAnswer.text,
    status,
    citations: selectedAnswer.citations,
    source: status === 'ANSWERED' ? 'RULES' : null,
    model: null,
    escalation: null,
    createdAt: new Date(now.getTime() + 1000).toISOString(),
  };

  const conversation = conversationId
    ? (() => {
        const existing = mockConversations.get(conversationId);
        return existing?.role === role ? structuredClone(existing.conversation) : null;
      })()
    : null;
  if (conversationId && !conversation) throw new Error('Conversation not found.');
  const title = conversation?.title ?? getConversationTitle(question);
  const nextConversation: AssistantConversation = {
    id: conversationIdForReply,
    title,
    createdAt: conversation?.createdAt ?? createdAt,
    lastMessageAt: assistantMessage.createdAt,
    messages: [...(conversation?.messages ?? []), userMessage, assistantMessage],
  };
  mockConversations.set(conversationIdForReply, { role, conversation: nextConversation });

  return {
    conversation: {
      id: conversationIdForReply,
      title,
    },
    question: userMessage,
    answer: assistantMessage,
  };
}

const mockNameForRole = (role: AssistantUserRole) => role === 'WORKER' ? 'Amir Hakim' : 'Mira Aisyah';

function requireAssistantRole(role: SystemRole): asserts role is AssistantUserRole {
  if (role !== 'PROJECT_MANAGER' && role !== 'WORKER') {
    throw new AssistantMockError('Only Project Managers and Workers can use this action.', 'FORBIDDEN', 403);
  }
}

function requireAdminRole(role: SystemRole): void {
  if (role !== 'ADMIN') throw new AssistantMockError('Only Admins can access escalations.', 'FORBIDDEN', 403);
}

export async function escalateMockAssistantAnswer(
  messageId: string,
  role: SystemRole,
  input: EscalateAssistantMessageInput = {},
  delayMs = 180,
): Promise<Escalation> {
  requireAssistantRole(role);
  const note = input.note?.trim() ?? '';
  if (note.length > 500) throw new AssistantMockError('Escalation notes must be 500 characters or fewer.', 'VALIDATION_FAILED', 400);
  if (delayMs > 0) await new Promise<void>((resolve) => setTimeout(resolve, delayMs));

  const record = [...mockConversations.values()].find(({ role: owner, conversation }) =>
    owner === role && conversation.messages.some((message) => message.id === messageId));
  if (!record) throw new AssistantMockError('Assistant answer not found.', 'NOT_FOUND', 404);
  const messageIndex = record.conversation.messages.findIndex((message) => message.id === messageId);
  const answer = record.conversation.messages[messageIndex];
  if (!answer || answer.role !== 'ASSISTANT') throw new AssistantMockError('Only assistant answers can be escalated.', 'NOT_FOUND', 404);
  if (answer.escalation || [...mockEscalations.values()].some((item) => item.messageId === messageId)) {
    throw new AssistantMockError('This answer has already been escalated.', 'ALREADY_ESCALATED', 409);
  }
  const question = [...record.conversation.messages.slice(0, messageIndex)].reverse().find((message) => message.role === 'USER');
  if (!question) throw new AssistantMockError('The question for this answer could not be found.', 'NOT_FOUND', 404);

  const escalation: Escalation = {
    id: crypto.randomUUID(),
    status: 'OPEN',
    conversationId: record.conversation.id,
    messageId,
    askedBy: { id: role === 'WORKER' ? 'demo-worker' : 'demo-pm', name: mockNameForRole(role), role },
    question: question.text,
    answer: answer.text,
    answerStatus: answer.status ?? 'ANSWERED',
    citations: structuredClone(answer.citations),
    note: note || null,
    reply: null,
    repliedByName: null,
    repliedAt: null,
    createdAt: new Date().toISOString(),
  };
  mockEscalations.set(escalation.id, escalation);
  const messages = record.conversation.messages.map((item) => item.id === messageId
    ? { ...item, escalation: { id: escalation.id, status: 'OPEN' as const } }
    : item);
  mockConversations.set(record.conversation.id, { role, conversation: { ...record.conversation, messages } });
  return structuredClone(escalation);
}

export async function listMockAssistantEscalations(
  role: SystemRole,
  query: EscalationQuery = {},
): Promise<Escalation[]> {
  requireAdminRole(role);
  const status: EscalationStatus = query.status ?? 'OPEN';
  if (status !== 'OPEN' && status !== 'ANSWERED') {
    throw new AssistantMockError('Choose Open or Answered status.', 'INVALID_STATUS', 400);
  }
  const items = [...mockEscalations.values()].filter((item) => item.status === status);
  items.sort((a, b) => status === 'OPEN'
    ? Date.parse(a.createdAt) - Date.parse(b.createdAt)
    : Date.parse(b.repliedAt ?? b.createdAt) - Date.parse(a.repliedAt ?? a.createdAt));
  return structuredClone(status === 'ANSWERED' ? items.slice(0, 200) : items);
}

export async function replyMockAssistantEscalation(
  escalationId: string,
  input: ReplyToEscalationInput,
  role: SystemRole,
  delayMs = 180,
): Promise<Escalation> {
  requireAdminRole(role);
  const reply = input.reply.trim();
  if (!reply || reply.length > 2000) throw new AssistantMockError('Reply must be between 1 and 2,000 characters.', 'VALIDATION_FAILED', 400);
  if (delayMs > 0) await new Promise<void>((resolve) => setTimeout(resolve, delayMs));
  const current = mockEscalations.get(escalationId);
  if (!current) throw new AssistantMockError('Escalation not found.', 'NOT_FOUND', 404);
  if (current.status !== 'OPEN') throw new AssistantMockError('This escalation has already been answered.', 'ESCALATION_CLOSED', 409);

  const conversationRecord = mockConversations.get(current.conversationId);
  if (!conversationRecord) throw new AssistantMockError('Conversation not found.', 'NOT_FOUND', 404);
  const repliedAt = new Date(Math.max(Date.now(), Date.parse(conversationRecord.conversation.lastMessageAt) + 1)).toISOString();
  const updated: Escalation = { ...current, status: 'ANSWERED', reply, repliedByName: 'Sample Admin', repliedAt };
  mockEscalations.set(escalationId, updated);
  const replyMessage: ChatMessage = {
    id: crypto.randomUUID(),
    conversationId: current.conversationId,
    role: 'ADMIN',
    text: reply,
    status: null,
    citations: [],
    source: null,
    model: null,
    authorName: 'Sample Admin',
    escalation: null,
    createdAt: repliedAt,
  };
  const messages = conversationRecord.conversation.messages.map((message) => message.id === current.messageId
    ? { ...message, escalation: { id: escalationId, status: 'ANSWERED' as const } }
    : message);
  mockConversations.set(current.conversationId, {
    role: conversationRecord.role,
    conversation: { ...conversationRecord.conversation, lastMessageAt: repliedAt, messages: [...messages, replyMessage] },
  });
  return structuredClone(updated);
}

export function getMockAssistantService(role: SystemRole): AssistantService {
  return {
    ask: (input) => {
      requireAssistantRole(role);
      return askMockAssistant(input.question, role, input.conversationId);
    },
    listConversations: (query) => {
      requireAssistantRole(role);
      return listMockAssistantConversations(role, query?.search);
    },
    getConversation: (conversationId) => {
      requireAssistantRole(role);
      return getMockAssistantConversation(role, conversationId);
    },
    escalateMessage: (messageId, input) => escalateMockAssistantAnswer(messageId, role, input),
    listEscalations: (query) => listMockAssistantEscalations(role, query),
    replyToEscalation: (escalationId, input) => replyMockAssistantEscalation(escalationId, input, role),
  };
}
