import type { ReactNode } from 'react';
import { cx } from '@/lib/cx';
import { cardClasses, sectionTitleClasses } from './card';

/**
 * The one pattern for searchable / filterable lists (the Equipment Inventory panel):
 * a single panel holding the title and count, the toolbar (view toggle, search,
 * filters, panel actions), optional notes, the results (tile grid or table) and an
 * optional footer (pagination). Results never sit outside the panel.
 *
 * Tables inside: wrap them in `tableClasses.bleed` so they run edge to edge and
 * scroll inside the panel. Tile grids: `grid gap-4` with `tileClasses()` items.
 */
export function ListPanel({
  title,
  description,
  toolbar,
  notes,
  footer,
  headingId,
  as: Heading = 'h2',
  className,
  children,
}: {
  title: ReactNode;
  /** Count / summary line under the title, e.g. "7 items match your filters". */
  description?: ReactNode;
  /** View toggle, search, filters and panel-level buttons, laid out on the right. */
  toolbar?: ReactNode;
  /** Small helper line(s) under the header, e.g. "1 decommissioned hidden · Show". */
  notes?: ReactNode;
  /** Pagination or summary row; rendered with a divider at the bottom of the panel. */
  footer?: ReactNode;
  headingId?: string;
  as?: 'h2' | 'h3';
  className?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={headingId} className={cardClasses({ className })}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Heading id={headingId} className={sectionTitleClasses}>
            {title}
          </Heading>
          {description ? <p className="mt-1 text-sm text-muted">{description}</p> : null}
        </div>
        {toolbar ? <div className="flex flex-wrap items-center gap-3">{toolbar}</div> : null}
      </div>
      {notes ? <div className="mt-2 text-xs text-muted">{notes}</div> : null}
      <div className="mt-5">{children}</div>
      {footer ? <div className="-mx-6 -mb-6 mt-6 border-t border-edge px-6 py-4">{footer}</div> : null}
    </section>
  );
}
