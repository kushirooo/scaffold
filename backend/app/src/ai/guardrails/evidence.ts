import type { FactRegistry, FactType } from './fact-registry.js';

/**
 * Keeps only the cited fact IDs that were really sent (and, when given, whose
 * type is allowed). Duplicates go; the order of first use stays. An item left
 * with no ID is dropped by the caller (Sprint 3 §5.4, checks 2 and 4).
 */
export function filterEvidence(
  ids: unknown,
  registry: FactRegistry,
  allowedTypes?: readonly FactType[],
): string[] {
  if (!Array.isArray(ids)) {
    return [];
  }

  const kept: string[] = [];
  for (const raw of ids) {
    if (typeof raw !== 'string') continue;
    const id = raw.trim();
    const fact = registry.get(id);
    if (!fact || kept.includes(id)) continue;
    if (allowedTypes && !allowedTypes.includes(fact.type)) continue;
    kept.push(id);
  }
  return kept;
}
