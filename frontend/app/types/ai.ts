export type AiSource = 'AI' | 'RULES';
export const AI_SOURCE_LABELS: Record<AiSource, string> = {
  AI: 'AI-generated',
  RULES: 'Generated without AI',
};
export type CitationType =
  | 'PROJECT' | 'TASK' | 'MILESTONE' | 'DELAY_LOG' | 'BUDGET' | 'EXPENSE'
  | 'RECEIPT' | 'POLICY' | 'POLICY_IMAGE' | 'ADMIN_REPLY';

export type AiState = 'ON' | 'NOT_SET_UP' | 'UNAVAILABLE';
export type AiUnavailableReason =
  | 'KEY_REJECTED' | 'NO_CREDIT' | 'DAILY_LIMIT' | 'PROVIDER_DOWN';

export interface AiStatus {
  enabled: boolean;
  state: AiState;
  reason: AiUnavailableReason | null;
}

export type AiFeature = 'ASSISTANT' | 'ADMIN' | 'SUMMARY' | 'ANALYSIS';

const adminReasons: Record<AiUnavailableReason, string> = {
  KEY_REJECTED: 'AI is off: DeepSeek rejected the key. Check the key on the server.',
  NO_CREDIT: 'AI is off: the DeepSeek account has no credit left. Top it up to turn AI back on.',
  DAILY_LIMIT: "AI is off until midnight: today's AI limit is used up.",
  PROVIDER_DOWN: 'AI is off: DeepSeek is not responding. The system keeps trying.',
};

export function aiNoticeText(status: AiStatus | null, feature: AiFeature): string | null {
  if (!status || status.state === 'ON') return null;
  const missing = status.state === 'NOT_SET_UP';
  if (feature === 'ADMIN') {
    if (missing) return 'AI is not set up. Add the DeepSeek key on the server to turn it on.';
    return status.reason ? adminReasons[status.reason] : 'AI is not available right now.';
  }
  const message = missing ? 'is not set up yet.' : 'is not available right now.';
  if (feature === 'ASSISTANT') {
    return 'The assistant ' + message + ' You can still write your question and send it to an admin.';
  }
  const output = feature === 'SUMMARY' ? 'Summaries' : 'Analyses';
  return 'AI ' + message + ' ' + output + ' are made from your project records without AI.';
}
