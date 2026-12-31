import type {
  AiCredit,
  AiCreditBalance,
  AiCreditCheck,
  AiCreditError,
  AiSwitch,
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

/** Under this amount a currency counts as low. Others fall back to 1.00. */
export const LOW_CREDIT_THRESHOLDS: Record<string, number> = { USD: 1, CNY: 7 };
export const DEFAULT_LOW_CREDIT_THRESHOLD = 1;

export function lowCreditThreshold(currency: string): number {
  return Object.hasOwn(LOW_CREDIT_THRESHOLDS, currency) ? LOW_CREDIT_THRESHOLDS[currency] : DEFAULT_LOW_CREDIT_THRESHOLD;
}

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

/** `5.00`, `1,250.50`. */
export function formatAmount(total: number): string {
  return total.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** `USD 5.00`: the currency appears once. */
export function formatBalance(balance: AiCreditBalance): string {
  return `${balance.currency} ${formatAmount(balance.total)}`;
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

export type AiUsageWarningKind = 'NOT_SET_UP' | 'CREDIT_CHECK_OFF' | 'NO_CREDIT' | 'LOW_CREDIT' | 'LAST_ERROR';

export interface AiUsageWarning {
  kind: AiUsageWarningKind;
  text: string;
  /** `strong` is for a stopped feature; `soft` is a heads-up. */
  tone: 'strong' | 'soft';
}

/** True when there is at least one balance and each is under its currency's threshold. */
export function isCreditLow(credit: Pick<AiCredit, 'balances'>): boolean {
  return credit.balances.length > 0 && credit.balances.every((balance) => balance.total < lowCreditThreshold(balance.currency));
}

/** A failed last check means the balance shown may be out of date. */
export function isCreditStale(credit: Pick<AiCredit, 'lastError'>): boolean {
  return credit.lastError !== null;
}

export function getAiUsageWarnings(data: Pick<AiUsageData, 'aiEnabled' | 'credit'> & { creditCheck?: AiCreditCheck }): AiUsageWarning[] {
  const warnings: AiUsageWarning[] = [];
  if (!data.aiEnabled) {
    warnings.push({ kind: 'NOT_SET_UP', text: 'AI is not set up.', tone: 'soft' });
  } else if (data.creditCheck === 'OFF') {
    warnings.push({ kind: 'CREDIT_CHECK_OFF', text: 'Credit check is off (AI jobs disabled).', tone: 'soft' });
  }
  const credit = data.credit;
  if (credit) {
    // A 402 on the last check counts even when the last good read said available.
    if (credit.isAvailable === false || credit.lastError === 'NO_CREDIT') {
      warnings.push({ kind: 'NO_CREDIT', text: 'No credit left. Top up to turn AI back on.', tone: 'strong' });
    } else if (isCreditLow(credit)) {
      warnings.push({ kind: 'LOW_CREDIT', text: 'Credit is running low.', tone: 'soft' });
    }
    if (credit.lastError && credit.lastError !== 'NO_CREDIT') {
      warnings.push({ kind: 'LAST_ERROR', text: LAST_ERROR_TEXT[credit.lastError], tone: credit.lastError === 'KEY_REJECTED' ? 'strong' : 'soft' });
    }
  }
  return warnings;
}

/** Asked before the Admin turns every AI feature off. Turning on needs no question. */
export const AI_SWITCH_CONFIRM_TEXT =
  'Turn off all AI features? Summaries, delay analyses and the assistant will use rule-based answers, receipt and policy-image reading will wait, and no DeepSeek credit is used until you turn them back on.';

/** Body of `PATCH /ai/settings`. */
export function aiSwitchRequestBody(enabled: boolean): { enabled: boolean } {
  return { enabled };
}

/** `25 Dec 2026, 10:00`. Pass a time zone to fix it; the default is the browser's. */
export function formatSwitchTime(updatedAt: string, timeZone?: string): string | null {
  const time = new Date(updatedAt);
  if (Number.isNaN(time.getTime())) return null;
  return time.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone });
}

/** `Turned off by Alex Admin, 25 Dec 2026, 10:00`. Null while the switch is on. */
export function aiSwitchStatusLine(aiSwitch: Pick<AiSwitch, 'enabled' | 'updatedByName' | 'updatedAt'>, timeZone?: string): string | null {
  if (aiSwitch.enabled) return null;
  const time = aiSwitch.updatedAt ? formatSwitchTime(aiSwitch.updatedAt, timeZone) : null;
  return `Turned off by ${aiSwitch.updatedByName ?? 'an admin'}${time ? `, ${time}` : ''}`;
}

function parseAiSwitch(value: unknown): AiSwitch | null {
  if (!isRecord(value) || typeof value.enabled !== 'boolean') return null;
  const { updatedByName, updatedAt } = value;
  return {
    enabled: value.enabled,
    updatedByName: typeof updatedByName === 'string' ? updatedByName : null,
    updatedAt: typeof updatedAt === 'string' ? updatedAt : null,
  };
}

/** The `data` of a `PATCH /ai/settings` reply, or null when it is not that shape. */
export function parseAiSwitchResponse(value: unknown): { message: string; data: AiSwitch } | null {
  if (!isRecord(value) || typeof value.message !== 'string') return null;
  const data = parseAiSwitch(value.data);
  return data ? { message: value.message, data } : null;
}

const CREDIT_CHECKS: readonly string[] = ['ON', 'OFF', 'NOT_SET_UP'];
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
    value.byFeature.every((item) => isRecord(item) && typeof item.feature === 'string' && isNumber(item.calls) && isNumber(item.tokens))
  );
}

/** The `data` of a `GET /ai/usage` reply, or null when the reply is not that shape. */
export function parseAiUsage(value: unknown): AiUsageData | null {
  if (!isRecord(value) || !isRecord(value.data)) return null;
  const { aiEnabled, credit, usage } = value.data;
  if (typeof aiEnabled !== 'boolean') return null;
  if (credit !== null && !isCredit(credit)) return null;
  if (!isUsage(usage)) return null;
  // A reply without a known creditCheck (an older backend) adds no warning.
  const creditCheck: AiCreditCheck = typeof value.data.creditCheck === 'string' && CREDIT_CHECKS.includes(value.data.creditCheck) ? (value.data.creditCheck as AiCreditCheck) : 'ON';
  return { aiEnabled, creditCheck, credit: credit as AiCredit | null, aiSwitch: parseAiSwitch(value.data.aiSwitch), usage };
}
