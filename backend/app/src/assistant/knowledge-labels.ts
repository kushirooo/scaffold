/** Passage labels of the contract (9.3), used in citations. */
export const receiptLabel = (description: string, expenseDate: string) =>
  `Receipt: ${description} (${expenseDate})`;

export const policySectionLabel = (title: string, section: number) =>
  `${title} §${section}`;

export const policyImageLabel = (
  title: string,
  caption: string | null | undefined,
  fileName: string,
) => `${title} · image "${caption?.trim() || fileName}"`;
