import type { ReactNode } from 'react';
import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';
import { cx } from '@/lib/cx';
import { TONE_BOX } from '@/lib/tones';

type MessageTone = 'error' | 'success' | 'warning' | 'info';

const TONE = { error: 'danger', success: 'success', warning: 'warning', info: 'info' } as const;
const ICON = { error: CircleAlert, success: CircleCheck, warning: TriangleAlert, info: Info } as const;

/** P1 / P2: icon + 8px corners, in the C4 status colours. */
export function Message({
  tone = 'error',
  title,
  action,
  role,
  className,
  children,
}: {
  tone?: MessageTone;
  title?: ReactNode;
  action?: ReactNode;
  role?: 'alert' | 'status';
  className?: string;
  children?: ReactNode;
}) {
  const Icon = ICON[tone];
  return (
    <div
      role={role ?? (tone === 'error' ? 'alert' : 'status')}
      className={cx('flex items-start gap-2.5 rounded-message border px-4 py-3 text-sm', TONE_BOX[TONE[tone]], className)}
    >
      <Icon aria-hidden="true" className="mt-0.5 size-[18px] shrink-0" />
      <div className="min-w-0 flex-1">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className={title ? 'mt-0.5' : undefined}>{children}</div> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
