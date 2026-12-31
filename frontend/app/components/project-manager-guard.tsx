'use client';

import Link from 'next/link';
import { useSession } from '@/components/session-provider';
import { Card, Spinner, buttonClasses } from '@/components/ui';

/**
 * Role gate for project management routes.
 *
 * The session is restored by `SessionProvider` and auth failures are handled by
 * `AuthGuard`, which renders this component only for an authenticated user.
 */
export default function ProjectManagerGuard({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const { user } = useSession();

  // Defensive fallback if the guard is ever composed without AuthGuard above it.
  if (!user) {
    return (
      <main role="status" className="flex items-center justify-center gap-2 p-8 text-sm text-muted">
        <Spinner className="text-brand-navy" />
        Checking access…
      </main>
    );
  }

  if (user.role !== 'PROJECT_MANAGER') {
    return (
      <main className="flex min-h-[70vh] items-center justify-center px-4 py-8" role="alert">
        <Card className="w-full max-w-md text-center">
          <h1 className="text-xl font-semibold text-ink">Project Manager Access Required</h1>
          <p className="mt-2 text-sm text-muted">Your account cannot open project management pages.</p>
          <Link href="/dashboard" className={buttonClasses({ className: 'mt-6' })}>
            Back to Dashboard
          </Link>
        </Card>
      </main>
    );
  }

  return children;
}
