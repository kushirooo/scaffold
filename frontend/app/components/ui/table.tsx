import type { ComponentProps } from 'react';
import { cx } from '@/lib/cx';

/**
 * X4 header: 12px mono uppercase, 0.1em tracking, rule below.
 * X5 rows: 48px. X6: subtle hover tint.
 */
export const tableClasses = {
  wrapper: 'overflow-x-auto rounded-card border border-outline bg-surface shadow-card',
  table: 'w-full border-collapse text-left',
  headRow: 'border-b border-outline',
  th: 'px-4 py-3 font-mono text-xs font-medium uppercase tracking-caps whitespace-nowrap text-muted',
  row: 'h-12 border-b border-divider transition-colors last:border-0 hover:bg-canvas',
  td: 'px-4 py-3 align-middle text-sm text-body',
  numeric: 'text-right font-mono tabular-nums',
} as const;

/** Bordered, scrollable table container. */
export function TableCard({ className, ...rest }: ComponentProps<'div'>) {
  return <div className={cx(tableClasses.wrapper, className)} {...rest} />;
}
