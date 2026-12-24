/** `@Transform` helper: the backend trims every string before it validates (contract 1.1). */
export const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;
