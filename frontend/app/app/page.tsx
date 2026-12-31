import type { Metadata } from 'next';
import Link from 'next/link';
import PublicShell from '@/components/public/public-shell';
import { FeaturedProjects } from '@/components/gallery/public-gallery-view';
import { buttonClasses } from '@/components/ui';
import { PUBLIC_LINKS } from '@/lib/public-site';

export const metadata: Metadata = { title: { absolute: 'Raf Consult | RafPMS' } };

/** Public landing page. No session check and no redirect. */
export default function Home() {
  return (
    <PublicShell>
      <section className="surface-dark bg-brand-navy">
        <div className="mx-auto w-full max-w-7xl px-4 py-20 sm:px-6 sm:py-28 lg:px-8">
          <p className="font-mono text-sm text-white/80">Raf Consult</p>
          <h1 className="mt-4 max-w-3xl font-display text-5xl leading-tight font-normal text-white sm:text-6xl">
            <span className="italic">Intelligence</span> in Construction
          </h1>
          <p className="mt-6 max-w-xl text-base text-white/80">
            RafPMS is where Raf Consult plans, tracks and delivers its projects.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            {PUBLIC_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={buttonClasses({ variant: 'secondary' })}
              >
                {link.label}
              </Link>
            ))}
            <Link href="/login" className={buttonClasses({ variant: 'secondary' })}>
              Staff Log In
            </Link>
          </div>
        </div>
      </section>
      <FeaturedProjects />
    </PublicShell>
  );
}
