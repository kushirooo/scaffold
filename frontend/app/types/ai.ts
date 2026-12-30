/** Shared AI contract types used by the Sprint 3 frontend features. */
export type AiState = 'ON' | 'NOT_SET_UP' | 'UNAVAILABLE';

export type AiUnavailableReason =
  | 'KEY_REJECTED'
  | 'NO_CREDIT'
  | 'DAILY_LIMIT'
  | 'PROVIDER_DOWN'
  | 'TURNED_OFF';

export type AiSource = 'AI' | 'RULES';

/** Citation kinds shared by AI summaries, delay analysis, and assistant responses. */
export type CitationType =
  | 'PROJECT'
  | 'TASK'
  | 'MILESTONE'
  | 'DELAY_LOG'
  | 'BUDGET'
  | 'EXPENSE'
  | 'RECEIPT'
  | 'POLICY'
  | 'POLICY_IMAGE'
  | 'ADMIN_REPLY'
  | 'SYSTEM_GUIDE';

/** US11 can also cite a derived indicator as a fact. */
export type FactType = CitationType | 'INDICATOR';

/** Sanitised evidence text returned to the frontend; it contains no database IDs. */
export interface Fact {
  id: string;
  type: FactType;
  text: string;
}

export const AI_SOURCE_LABELS: Record<AiSource, string> = {
  AI: 'AI-generated',
  RULES: 'Generated without AI',
};

export type AiNoticeFeature = 'SUMMARY' | 'ANALYSIS' | 'ASSISTANT' | 'ADMIN';

/** `GET /ai/status` data. The backend only sends `reason` to an Admin. */
export interface AiStatus {
  enabled: boolean;
  state: AiState;
  reason: AiUnavailableReason | null;
}

/** The standard GET response envelope for `GET /ai/status`. */
export interface AiStatusResponse {
  data: AiStatus;
}

const AI_STATES: readonly AiState[] = ['ON', 'NOT_SET_UP', 'UNAVAILABLE'];
const UNAVAILABLE_REASONS: readonly AiUnavailableReason[] = ['KEY_REJECTED', 'NO_CREDIT', 'DAILY_LIMIT', 'PROVIDER_DOWN', 'TURNED_OFF'];

export function isAiStatusResponse(value: unknown): value is AiStatusResponse {
  if (value === null || typeof value !== 'object' || !('data' in value)) return false;
  const data = value.data;
  if (data === null || typeof data !== 'object') return false;
  const status = data as Record<string, unknown>;
  const validReason = status.reason === null || (typeof status.reason === 'string' && UNAVAILABLE_REASONS.includes(status.reason as AiUnavailableReason));
  return typeof status.enabled === 'boolean' && typeof status.state === 'string' && AI_STATES.includes(status.state as AiState) && validReason && (status.state === 'UNAVAILABLE' || status.reason === null);
}

export interface AiStatusEvents {
  addEventListener(type: 'focus', listener: () => void): void;
  removeEventListener(type: 'focus', listener: () => void): void;
}

/** Shared observable status reader used by useAiStatus and its dependency-free tests. */
export function createAiStatusController(
  request: () => Promise<unknown>,
  update: (status: AiStatus | null) => void,
  events: AiStatusEvents,
) {
  let latest = 0;
  let active = false;
  const refresh = async () => {
    const id = ++latest;
    try {
      const response = await request();
      if (!isAiStatusResponse(response)) throw new Error('Invalid AI status response.');
      if (id === latest) update(response.data);
    } catch {
      if (id === latest) update(null);
    }
  };
  const focus = () => { void refresh(); };
  return {
    refresh,
    mount() {
      active = true;
      void Promise.resolve().then(() => { if (active) void refresh(); });
      events.addEventListener('focus', focus);
      return () => { active = false; latest += 1; events.removeEventListener('focus', focus); };
    },
  };
}

const ADMIN_REASON_MESSAGES: Record<AiUnavailableReason, string> = {
  KEY_REJECTED: 'AI is off: DeepSeek rejected the key. Check the key on the server.',
  NO_CREDIT: 'AI is off: the DeepSeek account has no credit left. Top it up to turn AI back on.',
  DAILY_LIMIT: "AI is off until midnight: today's AI limit is used up.",
  PROVIDER_DOWN: 'AI is off: DeepSeek is not responding. The system keeps trying.',
  TURNED_OFF: 'AI is off: an admin turned off the AI features.',
};
const FEATURE_MESSAGES: Record<Exclude<AiNoticeFeature, 'ADMIN'>, { notSetUp: string; unavailable: string }> = {
  SUMMARY: { notSetUp: 'AI is not set up yet. Summaries are made from your project records without AI.', unavailable: 'AI is not available right now. Summaries are made from your project records without AI.' },
  ANALYSIS: { notSetUp: 'AI is not set up yet. Analyses are made from your project records without AI.', unavailable: 'AI is not available right now. Analyses are made from your project records without AI.' },
  ASSISTANT: { notSetUp: 'The assistant is not set up yet. You can still write your question and send it to an admin.', unavailable: 'The assistant is not available right now. You can still write your question and send it to an admin.' },
};
export function getAiNotice(status: AiStatus | null, feature: AiNoticeFeature): { role: 'status'; message: string } | null {
  if (!status || status.state === 'ON') return null;
  if (feature === 'ADMIN') {
    if (status.state === 'NOT_SET_UP') return { role: 'status', message: 'AI is not set up. Add the DeepSeek key on the server to turn it on.' };
    return { role: 'status', message: status.reason ? ADMIN_REASON_MESSAGES[status.reason] : 'AI is not available right now.' };
  }
  const messages = FEATURE_MESSAGES[feature];
  return { role: 'status', message: status.state === 'NOT_SET_UP' ? messages.notSetUp : messages.unavailable };
}
