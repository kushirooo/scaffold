import type { ComponentProps, ReactNode } from 'react';
import { cx } from '@/lib/cx';

// 16px radius · grey shadow-sm · soft edge · 24px padding.
export function cardClasses({ padded = true, className }: { padded?: boolean; className?: string } = {}) {
  return cx('rounded-card border border-edge bg-surface shadow-card', padded && 'p-6', className);
}

/**
 * A tile nested inside a panel (item cards in a grid, inner boxes): 12px radius,
 * soft edge, no shadow. Add `interactiveTileClasses` only when the whole tile is clickable.
 */
export function tileClasses({ padded = true, className }: { padded?: boolean; className?: string } = {}) {
  return cx('rounded-tile border border-edge bg-surface', padded && 'p-4', className);
}

/** Hover feedback for a tile or card that is itself a link or button. Never on static tiles. */
export const interactiveTileClasses = 'cursor-pointer transition-colors hover:border-brand-navy/40 hover:bg-canvas/60';

export function Card({
  padded = true,
  as: Tag = 'section',
  className,
  ...rest
}: Omit<ComponentProps<'section'>, 'ref'> & { padded?: boolean; as?: 'section' | 'div' | 'article' }) {
  return <Tag className={cardClasses({ padded, className })} {...rest} />;
}

/** T3: section / panel title, 20px semibold, Title Case copy (W5). */
export const sectionTitleClasses = 'text-xl font-semibold text-ink';

/** Card heading row: title (+ optional description) on the left, actions on the right. */
export function CardHeader({
  title,
  description,
  actions,
  as: Heading = 'h2',
  headingId,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  as?: 'h2' | 'h3';
  /** id for the heading, so a section can use aria-labelledby. */
  headingId?: string;
  className?: string;
}) {
  return (
    <div className={cx('mb-5 flex flex-wrap items-start justify-between gap-4', className)}>
      <div className="min-w-0">
        <Heading id={headingId} className={sectionTitleClasses}>
          {title}
        </Heading>
        {description ? <p className="mt-1 text-sm text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-3">{actions}</div> : null}
    </div>
  );
}
