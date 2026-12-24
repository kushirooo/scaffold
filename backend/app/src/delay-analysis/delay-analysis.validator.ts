import {
  cutToSentence,
  filterEvidence,
  isOneOf,
  limitWords,
  numbersSupported,
  sanitizeText,
  type FactRegistry,
} from '../ai/guardrails/index.js';
import {
  isAllowedActionTarget,
  SUGGESTION_ACTIONS,
  SUGGESTION_TARGET_TYPES,
  type AnalysisCause,
  type AnalysisContent,
  type AnalysisFactor,
  type AnalysisSuggestion,
  type DelayCause,
} from './delay-analysis.types.js';

/** Contract 5.4 check 6: bullets, factors and suggestions. */
export const ITEM_TEXT_MAX = 200;
export const EXPLANATION_MAX_WORDS = 120;
export const MAX_FACTORS = 4;
export const MAX_SUGGESTIONS = 4;

export interface ValidationContext {
  allowedCauses: readonly DelayCause[];
  /** How many indicators are active. One needs only 1 factor and 1 suggestion. */
  activeIndicatorCount: number;
  /** The title of the record behind a `PROJECT`, `TASK` or `MILESTONE` fact. */
  titleOf: (factId: string) => string | undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Cleaned and cut model text, or null when there is none. */
function itemText(value: unknown, maxChars: number): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const clean = sanitizeText(value, maxChars * 5);
  if (clean === '') {
    return null;
  }
  return cutToSentence(clean, maxChars);
}

function textsOf(registry: FactRegistry, ids: readonly string[]): string[] {
  return ids.flatMap((id) => {
    const fact = registry.get(id);
    return fact ? [fact.text] : [];
  });
}

/**
 * Checks 1 to 6 of Sprint 3 contract 5.4 on a delay analysis reply. Returns the
 * cleaned content, or null when the reply cannot be used (the caller retries,
 * then falls back). Items that fail are dropped; a bad primary cause, a bad
 * explanation or too little content fails the whole reply. Severity is not in
 * the reply: it always comes from the rules.
 */
export function validateAnalysisReply(
  parsed: unknown,
  registry: FactRegistry,
  context: ValidationContext,
): AnalysisContent | null {
  if (!isRecord(parsed)) {
    return null;
  }

  // Primary cause: an allowed cause, evidence, supported numbers.
  const rawCause = parsed.primaryCause;
  if (!isRecord(rawCause) || !isOneOf(rawCause.cause, context.allowedCauses)) {
    return null;
  }
  const causeEvidence = filterEvidence(rawCause.evidence, registry);
  const causeText = itemText(rawCause.explanation, ITEM_TEXT_MAX);
  if (
    causeEvidence.length === 0 ||
    causeText === null ||
    !numbersSupported(causeText, textsOf(registry, causeEvidence))
  ) {
    return null;
  }
  const primaryCause: AnalysisCause = {
    cause: rawCause.cause,
    explanation: causeText,
    evidence: causeEvidence,
  };

  // One active indicator needs exactly one factor and one suggestion
  // (contract 13.3): keep only the first valid ones.
  const single = context.activeIndicatorCount <= 1;
  const maxFactors = single ? 1 : MAX_FACTORS;
  const maxSuggestions = single ? 1 : MAX_SUGGESTIONS;

  // Factors: a bad one is dropped. Keep the first 4, and remember where each
  // kept one was in the reply, for the suggestions.
  const factors: AnalysisFactor[] = [];
  const keptIndex = new Map<number, number>();
  const rawFactors: unknown[] = Array.isArray(parsed.factors)
    ? parsed.factors
    : [];
  rawFactors.forEach((raw: unknown, originalIndex: number) => {
    if (factors.length >= maxFactors || !isRecord(raw)) {
      return;
    }
    const evidence = filterEvidence(raw.evidence, registry);
    const text = itemText(raw.text, ITEM_TEXT_MAX);
    if (
      !isOneOf(raw.cause, context.allowedCauses) ||
      evidence.length === 0 ||
      text === null ||
      !numbersSupported(text, textsOf(registry, evidence))
    ) {
      return;
    }
    keptIndex.set(originalIndex, factors.length);
    factors.push({ cause: raw.cause, text, evidence });
  });

  // Suggestions: an allowed action, a target fact that was sent, a kept
  // factor, evidence and supported numbers.
  const suggestions: AnalysisSuggestion[] = [];
  const rawSuggestions: unknown[] = Array.isArray(parsed.suggestions)
    ? parsed.suggestions
    : [];
  for (const raw of rawSuggestions) {
    if (suggestions.length >= maxSuggestions || !isRecord(raw)) {
      continue;
    }
    const targetFact =
      typeof raw.target === 'string'
        ? registry.get(raw.target.trim())
        : undefined;
    const reference =
      typeof raw.target === 'string'
        ? registry.resolve(raw.target.trim())
        : undefined;
    const targetType = SUGGESTION_TARGET_TYPES.find(
      (type) => type === targetFact?.type,
    );
    const factorIndex =
      typeof raw.factor === 'number' && Number.isInteger(raw.factor)
        ? keptIndex.get(raw.factor)
        : undefined;
    const evidence = filterEvidence(raw.evidence, registry);
    const text = itemText(raw.text, ITEM_TEXT_MAX);
    if (
      !isOneOf(raw.actionType, SUGGESTION_ACTIONS) ||
      !targetFact ||
      !reference ||
      !targetType ||
      !isAllowedActionTarget(raw.actionType, targetType) ||
      factorIndex === undefined ||
      evidence.length === 0 ||
      text === null ||
      !numbersSupported(text, textsOf(registry, evidence))
    ) {
      continue;
    }
    suggestions.push({
      text,
      actionType: raw.actionType,
      targetType,
      targetId: reference.id,
      targetTitle: context.titleOf(targetFact.id) ?? '',
      factorIndex,
      evidence,
    });
  }

  // Minimum content (check 5).
  const minimum = context.activeIndicatorCount <= 1 ? 1 : 2;
  if (factors.length < minimum || suggestions.length < minimum) {
    return null;
  }

  // The explanation may only use numbers of the facts behind the cause and
  // the kept factors.
  const explanationRaw =
    typeof parsed.explanation === 'string'
      ? sanitizeText(parsed.explanation, 5000)
      : '';
  if (explanationRaw === '') {
    return null;
  }
  const explanation = limitWords(explanationRaw, EXPLANATION_MAX_WORDS);
  const citedIds = [
    ...new Set([
      ...primaryCause.evidence,
      ...factors.flatMap((factor) => factor.evidence),
    ]),
  ];
  if (!numbersSupported(explanation, textsOf(registry, citedIds))) {
    return null;
  }

  return { primaryCause, factors, suggestions, explanation };
}
