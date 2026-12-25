import { cx } from '@/lib/cx';

/** First letters of the first and last name, e.g. "Aina Rahman" → "AR". */
export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1][0] ?? '') : '';
  return (first + last).toUpperCase();
}

const SIZES = {
  sm: 'size-8 text-xs',
  md: 'size-11 text-base',
  lg: 'size-14 text-xl',
} as const;

/** L6: navy rounded square with white initials. */
export function Avatar({ name, size = 'md', className }: { name: string; size?: keyof typeof SIZES; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        'inline-flex shrink-0 items-center justify-center rounded-avatar bg-brand-navy font-semibold text-white',
        SIZES[size],
        className,
      )}
    >
      {getInitials(name)}
    </span>
  );
}
