'use client';

import Navbar from '@/components/navbar';
import AssistantLauncher from '@/components/assistant/assistant-launcher';
import { useSession } from '@/components/session-provider';
import { SessionExpiryGuard } from '@/components/session/session-expiry-guard';
import { Button, Card, Spinner } from '@/components/ui';

interface AuthGuardProps {
  children: React.ReactNode;
}

/**
 * Gate for authenticated routes: renders children only for a freshly verified
 * session, an error panel with a retry, or a neutral redirect message.
 *
 * The 401 redirect deliberately lives in `SessionProvider`, not here. With
 * `cacheComponents`, Next.js keeps hidden route trees in a React <Activity>
 * and, when a tree is re-shown, child effects run before the provider's effect.
 * A redirect in this component would then read the preserved
 * 'unauthenticated' state from before login and bounce /login <-> /projects.
 * Do not move that redirect back into the guard.
 */
export default function AuthGuard({ children }: AuthGuardProps) {
  const { status, user, error, retry } = useSession();

  if (status === 'loading' || (status === 'authenticated' && !user)) {
    return (
      <div role="status" className="flex min-h-screen items-center justify-center gap-2 bg-canvas text-sm text-muted">
        <Spinner className="text-brand-navy" />
        Verifying session…
      </div>
    );
  }

  if (status === 'error') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-canvas px-4" role="alert">
        <Card className="w-full max-w-md text-center">
          <h1 className="text-xl font-semibold text-ink">Could Not Verify Access</h1>
          <p className="mt-2 text-sm text-muted">
            {error ?? 'The server could not confirm your session. Please try again.'}
          </p>
          <Button onClick={retry} className="mt-6">
            Try Again
          </Button>
        </Card>
      </main>
    );
  }

  if (status === 'unauthenticated' || !user) {
    // SessionProvider is navigating to /login; keep the guard visually quiet
    // instead of issuing a redirect from rendered (possibly preserved) state.
    return (
      <div role="status" className="flex min-h-screen items-center justify-center gap-2 bg-canvas text-sm text-muted">
        <Spinner className="text-brand-navy" />
        Redirecting to sign in…
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-canvas">
      <div className="contents print:hidden">
        <Navbar user={user} />
      </div>
      {children}
      <div className="contents print:hidden">
        <AssistantLauncher role={user.role} />
        <SessionExpiryGuard />
      </div>
    </div>
  );
}
