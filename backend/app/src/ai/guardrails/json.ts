/**
 * Parses a model reply that must be one JSON object. A blank reply, invalid
 * JSON, an array, a string or `null` all give `null`.
 */
export function parseJsonObject(
  content: string | null | undefined,
): Record<string, unknown> | null {
  if (typeof content !== 'string' || content.trim() === '') {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return null;
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return null;
  }

  return parsed as Record<string, unknown>;
}

/** True when `value` is one of `list`. Narrows the type for fixed lists (G5). */
export function isOneOf<T extends string>(
  value: unknown,
  list: readonly T[],
): value is T {
  return (
    typeof value === 'string' && (list as readonly string[]).includes(value)
  );
}
