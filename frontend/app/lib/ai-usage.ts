import type {
  AiCredit,
  AiCreditBalance,
  AiCreditError,
  AiUsageData,
  AiUsageFeature,
  AiUsageToday,
} from '../types/ai-usage';

/** Friendly names for the features that log AI calls. */
export const AI_FEATURE_LABELS: Record<AiUsageFeature, string> = {
  SUMMARY: 'Summaries',
  DELAY_ANALYSIS: 'Delay analysis',
  ASSISTANT: 'Assistant',
  RECEIPT_OCR: 'Receipt reading',
  IMAGE_READ: 'Image reading',
};

export const LOW_CREDIT_THRESHOLD = 1;

const LAST_ERROR_TEXT: Record<AiCreditError, string> = {
  UNREACHABLE: 'Last check failed: DeepSeek could not be reached.',
  KEY_REJECTED: 'Last check failed: DeepSeek rejected the key.',
  NO_CREDIT: 'Last check failed: DeepSeek reports no credit.',
};

export function aiFeatureLabel(feature: string): string {
  return Object.hasOwn(AI_FEATURE_LABELS, feature)
    ? AI_FEATURE_LABELS[feature as AiUsageFeature]
    : feature;
}

/** `USD 5.00`. */
export function formatBalance(balance: AiCreditBalance): string {
  return `${balance.currency} ${balance.total.toFixed(2)}`;
}

/** `12,400`. */
export function formatCount(value: number): string {
  return Math.round(value).toLocaleString('en-US');
}

/** `12,400 of 1,000,000 tokens (1.2%)`. */
export function formatTokenLine(usage: Pick<AiUsageToday, 'tokensToday' | 'dailyLimit' | 'percentOfLimit'>): string {
  return `${formatCount(usage.tokensToday)} of ${formatCount(usage.dailyLimit)} tokens (${usage.percentOfLimit.toFixed(1)}%)`;
}

/** Width of the progress bar, kept between 0 and 100. */
export function progressWidth(percent: number): number {
  if (!Number.isFinite(percent)) return 0;
  return Math.min(100, Math.max(0, percent));
}

/** `checked just now`, `checked 3 min ago`, `checked 2 h ago`. */
export function formatCheckedAgo(checkedAt: string | null, now: number = Date.now()): string {
  if (!checkedAt) return 'not checked yet';
  const time = Date.parse(checkedAt);
  if (Number.isNaN(time)) return 'not checked yet';
  const minutes = Math.max(0, Math.floor((now - time) / 60_000));
  if (minutes < 1) return 'checked just now';
  if (minutes < 60) return `checked ${minutes} min ago`;
  return `checked ${Math.floor(minutes / 60)} h ago`;
}

export type AiUsageWarningKind = 'NOT_SET_UP' | 'NO_CREDIT' | 'LOW_CREDIT' | 'LAST_ERROR';

export interface AiUsageWarning {
  kind: AiUsageWarningKind;
  text: string;
  /** `strong` is for a stopped feature; `soft` is a heads-up. */
  tone: 'strong' | 'soft';
}

/** True when there is at least one balance and every one is under 1.00. */
export function isCreditLow(credit: Pick<AiCredit, 'balances'>): boolean {
  return credit.balances.length > 0 && credit.balances.every((balance) => balance.total < LOW_CREDIT_THRESHOLD);
}

export function getAiUsageWarnings(data: Pick<AiUsageData, 'aiEnabled' | 'credit'>): AiUsageWarning[] {
  const warnings: AiUsageWarning[] = [];
  if (!data.aiEnabled) {
    warnings.push({ kind: 'NOT_SET_UP', text: 'AI is not set up.', tone: 'soft' });
  }
  const credit = data.credit;
  if (credit) {
    if (credit.isAvailable === false) {
      warnings.push({ kind: 'NO_CREDIT', text: 'No credit left. Top up to turn AI back on.', tone: 'strong' });
    } else if (isCreditLow(credit)) {
      warnings.push({ kind: 'LOW_CREDIT', text: 'Credit is running low.', tone: 'soft' });
    }
    if (credit.lastError) {
      warnings.push({ kind: 'LAST_ERROR', text: LAST_ERROR_TEXT[credit.lastError], tone: 'soft' });
    }
  }
  return warnings;
}

const FEATURES = Object.keys(AI_FEATURE_LABELS);
const CREDIT_ERRORS: readonly string[] = ['UNREACHABLE', 'KEY_REJECTED', 'NO_CREDIT'];

const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object';
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function isCredit(value: unknown): value is AiCredit {
  if (!isRecord(value)) return false;
  return (
    (value.isAvailable === null || typeof value.isAvailable === 'boolean') &&
    (value.checkedAt === null || typeof value.checkedAt === 'string') &&
    (value.lastError === null || (typeof value.lastError === 'string' && CREDIT_ERRORS.includes(value.lastError))) &&
    Array.isArray(value.balances) &&
    value.balances.every((item) => isRecord(item) && typeof item.currency === 'string' && isNumber(item.total))
  );
}

function isUsage(value: unknown): value is AiUsageToday {
  if (!isRecord(value)) return false;
  return (
    isNumber(value.tokensToday) &&
    isNumber(value.dailyLimit) &&
    isNumber(value.percentOfLimit) &&
    isNumber(value.callsToday) &&
    Array.isArray(value.byFeature) &&
    value.byFeature.every((item) => isRecord(item) && typeof item.feature === 'string' && FEATURES.includes(item.feature) && isNumber(item.calls) && isNumber(item.tokens))
  );
}

/** The `data` of a `GET /ai/usage` reply, or null when the reply is not that shape. */
export function parseAiUsage(value: unknown): AiUsageData | null {
  if (!isRecord(value) || !isRecord(value.data)) return null;
  const { aiEnabled, credit, usage } = value.data;
  if (typeof aiEnabled !== 'boolean') return null;
  if (credit !== null && !isCredit(credit)) return null;
  if (!isUsage(usage)) return null;
  return { aiEnabled, credit: credit as AiCredit | null, usage };
}
