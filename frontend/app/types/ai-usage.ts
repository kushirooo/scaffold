/** `GET /ai/usage` data (Admin only). The backend sends cached values only. */
export type AiUsageFeature =
  | 'SUMMARY'
  | 'DELAY_ANALYSIS'
  | 'ASSISTANT'
  | 'RECEIPT_OCR'
  | 'IMAGE_READ';

export type AiCreditError = 'UNREACHABLE' | 'KEY_REJECTED' | 'NO_CREDIT';

export interface AiCreditBalance {
  currency: string;
  total: number;
}

/**
 * `isAvailable` and `checkedAt` are null only when no read has ever worked
 * and the last check failed (see `lastError`).
 */
export interface AiCredit {
  isAvailable: boolean | null;
  balances: AiCreditBalance[];
  checkedAt: string | null;
  lastError: AiCreditError | null;
}

export interface AiFeatureUsage {
  feature: AiUsageFeature;
  calls: number;
  tokens: number;
}

export interface AiUsageToday {
  tokensToday: number;
  dailyLimit: number;
  percentOfLimit: number;
  callsToday: number;
  byFeature: AiFeatureUsage[];
}

export interface AiUsageData {
  aiEnabled: boolean;
  credit: AiCredit | null;
  usage: AiUsageToday;
}

export interface AiUsageResponse {
  data: AiUsageData;
}
