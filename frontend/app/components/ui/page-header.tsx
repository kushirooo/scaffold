import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { cx } from '@/lib/cx';

/** Inline text link: navy, medium weight, underline on hover. */
export const linkClasses = 'font-medium text-brand-navy underline-offset-2 hover:underline';

export function BackLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <Link href={href} className={cx('inline-flex items-center gap-1.5 text-sm', linkClasses, className)}>
      <ArrowLeft aria-hidden="true" className="size-4" />
      {children}
    </Link>
  );
}

/** T2 32px light title · L3 title + muted subtitle (no eyebrow). */
export function PageHeader({
  title,
  description,
  actions,
  back,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  back?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cx('mb-6', className)}>
      {back ? <div className="mb-3">{back}</div> : null}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-page font-light text-ink">{title}</h1>
          {description ? <p className="mt-1.5 max-w-3xl text-sm text-muted">{description}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-3">{actions}</div> : null}
      </div>
    </header>
  );
}

/** L1 1280px content · L2 16 / 24 / 32px side padding. */
export const pageContainerClasses = 'mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8';
