'use client';

import Link from 'next/link';
import { useSession } from '@/components/session-provider';
import { isAdminRole } from '@/lib/user-admin';
import { Card, Spinner, buttonClasses } from '@/components/ui';

/**
 * Role gate for admin-only routes (US02 AC5 user management, US08 expenses).
 *
 * `SessionProvider` restores the session and `AuthGuard` handles the 401
 * redirect, so this guard only renders for an authenticated user. Non-admins
 * get an explicit "Access Denied" page and never see the admin data.
 */
export default function AdminGuard({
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

  if (!isAdminRole(user.role)) {
    return (
      <main className="flex min-h-[70vh] items-center justify-center px-4 py-8" role="alert">
        <Card className="w-full max-w-md text-center">
          <h1 className="text-xl font-semibold text-ink">Access Denied</h1>
          <p className="mt-2 text-sm text-muted">
            You need administrator permissions to open this page. Ask an
            administrator if you believe you should have access.
          </p>
          <Link href="/dashboard" className={buttonClasses({ className: 'mt-6' })}>
            Back to Dashboard
          </Link>
        </Card>
      </main>
    );
  }

  return children;
}
