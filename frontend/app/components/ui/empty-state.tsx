import type { ReactNode } from 'react';
import { Inbox } from 'lucide-react';
import { cx } from '@/lib/cx';

/** P4: dashed box + message + next action. */
export function EmptyState({
  title,
  description,
  action,
  icon,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cx(
        'flex flex-col items-center gap-2 rounded-card border-[1.5px] border-dashed border-outline px-6 py-8 text-center',
        className,
      )}
    >
      <span className="text-muted [&_svg]:size-7">{icon ?? <Inbox aria-hidden="true" />}</span>
      <p className="text-sm font-semibold text-ink">{title}</p>
      {description ? <p className="max-w-md text-sm text-muted">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
