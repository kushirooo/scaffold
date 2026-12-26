import Link from 'next/link';
import { Card, buttonClasses } from '@/components/ui';

/**
 * Public placeholder for `/`.
 *
 * Intentionally renders no session check and performs no redirect: the public
 * landing shell (hero, product intro, public navigation) ships in Phase 6.
 */
export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-12">
      <Card padded={false} className="w-full max-w-2xl p-12 text-center">
        <p className="text-sm font-semibold text-brand-navy">Raf Consult</p>
        <h1 className="mt-3 text-page font-light text-ink">RafPMS Project Management</h1>
        <p className="mt-3 text-sm text-body">
          RafPMS is Raf Consult&apos;s project management system. Sign in with your work account to
          open your dashboard.
        </p>
        <Link href="/login" className={buttonClasses({ className: 'mt-6' })}>
          Log In
        </Link>
        <p className="mt-8 text-xs text-muted">
          Placeholder page: the public landing shell ships in Phase 6.
        </p>
      </Card>
    </main>
  );
}
