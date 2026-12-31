import type { ComponentProps } from 'react';
import { cx } from '@/lib/cx';

/**
 * X4 header: 12px mono uppercase, 0.1em tracking, rule below.
 * X5 rows: 48px. Rows only get a hover tint when the row itself is clickable (`rowInteractive`).
 * First and last cells pad to 24px so a table can bleed to its panel's edges (`bleed`).
 */
export const tableClasses = {
  wrapper: 'overflow-x-auto rounded-card border border-edge bg-surface shadow-card',
  /** Full-width table inside a padded (p-6) panel; scrolls inside the panel, never past it. */
  bleed: '-mx-6 overflow-x-auto border-t border-edge',
  table: 'w-full border-collapse text-left',
  headRow: 'border-b border-edge',
  th: 'px-4 py-3 font-mono text-xs font-medium uppercase tracking-caps whitespace-nowrap text-muted first:pl-6 last:pr-6',
  row: 'h-12 border-b border-edge last:border-0',
  /** Add to `row` when clicking the row does something (opens the item). */
  rowInteractive: 'cursor-pointer transition-colors hover:bg-canvas',
  td: 'px-4 py-3 align-middle text-sm text-body first:pl-6 last:pr-6',
  numeric: 'text-right font-mono tabular-nums',
} as const;

/** Bordered, scrollable table container. */
export function TableCard({ className, ...rest }: ComponentProps<'div'>) {
  return <div className={cx(tableClasses.wrapper, className)} {...rest} />;
}
