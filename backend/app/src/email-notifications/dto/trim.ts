/** `@Transform` helper: the backend trims every string before it validates. */
export const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;
