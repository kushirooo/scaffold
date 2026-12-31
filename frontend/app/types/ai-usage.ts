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

/** `OFF`: key set but AI jobs disabled, so no balance check runs. */
export type AiCreditCheck = 'ON' | 'OFF' | 'NOT_SET_UP';

export interface AiFeatureUsage {
  /** A known `AiUsageFeature`, or a newer one this screen has no name for yet. */
  feature: string;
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

/** The Admin switch for every AI feature. `updatedAt` is null until it is first changed. */
export interface AiSwitch {
  enabled: boolean;
  updatedByName: string | null;
  updatedAt: string | null;
}

/** `PATCH /ai/settings` reply. */
export interface AiSwitchResponse {
  message: string;
  data: AiSwitch;
}

export interface AiUsageData {
  aiEnabled: boolean;
  creditCheck: AiCreditCheck;
  credit: AiCredit | null;
  /** Null when the backend is older than the switch. */
  aiSwitch: AiSwitch | null;
  usage: AiUsageToday;
}

export interface AiUsageResponse {
  data: AiUsageData;
}
