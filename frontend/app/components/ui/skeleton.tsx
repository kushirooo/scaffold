import { cx } from '@/lib/cx';

/** P3: grey placeholder shapes while content loads. */
export function Skeleton({ className }: { className?: string }) {
  return <div data-skeleton="" aria-hidden="true" className={cx('animate-pulse rounded-message bg-skeleton', className)} />;
}

/** Announces loading to screen readers and shows placeholder lines. */
export function SkeletonBlock({
  label,
  lines = 3,
  className,
}: {
  /** Screen-reader text, e.g. "Loading tasks…". */
  label: string;
  lines?: number;
  className?: string;
}) {
  const widths = ['w-11/12', 'w-4/5', 'w-full', 'w-2/3', 'w-5/6', 'w-3/4'];
  return (
    <div role="status" aria-live="polite" className={cx('flex flex-col gap-3', className)}>
      <span className="sr-only">{label}</span>
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton key={index} className={cx('h-4', widths[index % widths.length])} />
      ))}
    </div>
  );
}

/** Placeholder rows for a table or list. */
export function SkeletonRows({ label, rows = 4, className }: { label: string; rows?: number; className?: string }) {
  return (
    <div role="status" aria-live="polite" className={cx('flex flex-col gap-2', className)}>
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} className="h-12 w-full" />
      ))}
    </div>
  );
}
