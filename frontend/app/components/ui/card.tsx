import type { ComponentProps, ReactNode } from 'react';
import { cx } from '@/lib/cx';

// S2 24px radius · S4 grey shadow-sm · S5 #B4BCDB outline · L4 24px padding.
export function cardClasses({ padded = true, className }: { padded?: boolean; className?: string } = {}) {
  return cx('rounded-card border border-outline bg-surface shadow-card', padded && 'p-6', className);
}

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
