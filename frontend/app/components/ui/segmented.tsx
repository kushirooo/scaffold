import type { ReactNode } from 'react';
import { cx } from '@/lib/cx';

/** X2: selected option is filled navy with white text, pill shaped. */
export const segmentedContainerClasses =
  'inline-flex max-w-full gap-1 overflow-x-auto rounded-control border border-outline bg-surface p-1';

export function segmentedItemClasses(active: boolean, className?: string) {
  return cx(
    'inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-control px-4 text-sm font-semibold transition-colors [&_svg]:size-4',
    active ? 'bg-brand-navy text-white' : 'text-muted hover:bg-canvas hover:text-ink',
    className,
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  icon?: ReactNode;
  /** Accessible name when the option shows only an icon. */
  ariaLabel?: string;
}

/** Two to five mutually exclusive options (Active/Archived, list/grid …). */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cx(segmentedContainerClasses, className)}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          aria-label={option.ariaLabel}
          onClick={() => onChange(option.value)}
          className={segmentedItemClasses(option.value === value)}
        >
          {option.icon}
          {option.label}
        </button>
      ))}
    </div>
  );
}
