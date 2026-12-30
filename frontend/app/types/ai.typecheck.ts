import { AI_SOURCE_LABELS, getAiNotice, isAiStatusResponse } from './ai';
import type {
  AiNoticeFeature,
  AiSource,
  AiState,
  AiStatus,
  AiStatusResponse,
  AiUnavailableReason,
  CitationType,
  Fact,
  FactType,
} from './ai';

type Equal<Actual, Expected> =
  (<Value>() => Value extends Actual ? 1 : 2) extends
  (<Value>() => Value extends Expected ? 1 : 2)
    ? ((<Value>() => Value extends Expected ? 1 : 2) extends
        (<Value>() => Value extends Actual ? 1 : 2)
        ? true
        : false)
    : false;

type Assert<Condition extends true> = Condition;

type ExpectedCitationType =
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

/** These assertions are included in the normal `tsc --noEmit` project check. */
export type SharedAiTypeCompileChecks = [
  Assert<Equal<AiSource, 'AI' | 'RULES'>>,
  Assert<Equal<CitationType, ExpectedCitationType>>,
  Assert<Equal<FactType, ExpectedCitationType | 'INDICATOR'>>,
  Assert<Equal<Fact, { id: string; type: FactType; text: string }>>,
  Assert<Equal<AiState, 'ON' | 'NOT_SET_UP' | 'UNAVAILABLE'>>,
  Assert<
    Equal<
      AiUnavailableReason,
      'KEY_REJECTED' | 'NO_CREDIT' | 'DAILY_LIMIT' | 'PROVIDER_DOWN' | 'TURNED_OFF'
    >
  >,
  Assert<Equal<AiNoticeFeature, 'SUMMARY' | 'ANALYSIS' | 'ASSISTANT' | 'ADMIN'>>,
  Assert<
    Equal<
      AiStatus,
      { enabled: boolean; state: AiState; reason: AiUnavailableReason | null }
    >
  >,
  Assert<Equal<AiStatusResponse, { data: AiStatus }>>,
  Assert<Equal<typeof AI_SOURCE_LABELS, Record<AiSource, string>>>,
  Assert<
    Equal<
      Parameters<typeof getAiNotice>,
      [status: AiStatus | null, feature: AiNoticeFeature]
    >
  >,
  Assert<
    Equal<
      ReturnType<typeof getAiNotice>,
      { role: 'status'; message: string } | null
    >
  >,
  Assert<Equal<ReturnType<typeof isAiStatusResponse>, boolean>>,
];
