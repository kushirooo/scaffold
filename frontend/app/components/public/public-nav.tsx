'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cx } from '@/lib/cx';
import { PUBLIC_LINKS, isPublicLinkActive } from '@/lib/public-site';

/** Links of the public header. Renders nothing until a story adds one. */
export default function PublicNav() {
  return <PublicNavLinks pathname={usePathname()} />;
}

/** The links without the current path: the prerender fallback of `PublicNav`. */
export function PublicNavLinks({ pathname = '' }: { pathname?: string }) {
  if (PUBLIC_LINKS.length === 0) return null;

  return (
    <nav aria-label="Public pages" className="flex flex-wrap items-center gap-1">
      {PUBLIC_LINKS.map((link) => {
        const active = isPublicLinkActive(pathname, link.href);
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? 'page' : undefined}
            className={cx(
              'inline-flex h-11 items-center whitespace-nowrap rounded-control px-4 text-sm font-medium transition-colors',
              active
                ? 'bg-brand-navy/10 text-brand-navy'
                : 'text-muted hover:bg-brand-navy/10 hover:text-brand-navy',
            )}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
