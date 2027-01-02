'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff } from 'lucide-react';
import { getMe, login } from '@/services/authService';
import { safeNextPath } from '@/lib/navigation';
import { SESSION_TEXT } from '@/lib/session';
import { Button, Input, Message, Spinner } from '@/components/ui';

// Labels on the navy panel: 14px medium white (F6 on a dark surface).
// Login keeps its mono character (user request): subtitle, field labels and field text in IBM Plex Mono.
const LABEL = 'font-mono block text-sm font-medium text-white';

/** Password visibility icon; `off` shows the crossed-out eye. Also used by the user dashboard. */
export function EyeIcon({ off }: { off: boolean }) {
  const Icon = off ? EyeOff : Eye;
  return <Icon aria-hidden="true" className="size-[18px]" />;
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    let cancelled = false;
    // Read ?next from window.location so this page needs no Suspense boundary.
    const params = new URLSearchParams(window.location.search);
    const next = safeNextPath(params.get('next'), '/dashboard');
    void getMe()
      .then(() => {
        if (!cancelled) router.replace(next);
      })
      .catch(() => {
        if (!cancelled) {
          setExpired(params.get('reason') === 'expired');
          setCheckingSession(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [router]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);
    try {
      const result = await login(email, password, rememberMe);
      const next = safeNextPath(
        new URLSearchParams(window.location.search).get('next'),
        result.redirectTo || '/dashboard',
      );
      router.replace(next);
    } catch (error) {
      // Messages are backend-owned: show the API's message verbatim, no hardcoded copy here.
      setErrorMessage(error instanceof Error ? error.message : null);
    } finally {
      setSubmitting(false);
    }
  };

  if (checkingSession) {
    return (
      <main id="main" aria-label="Log in" className="flex min-h-screen items-center justify-center bg-canvas">
        <p role="status" className="flex items-center gap-2 text-sm text-muted">
          <Spinner className="text-brand-navy" />
          Loading…
        </p>
      </main>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <main id="main" aria-label="Log in" className="flex flex-1 flex-col lg:flex-row">
        {/* Sign-in panel */}
        <section className="surface-dark flex flex-1 flex-col justify-center bg-brand-navy px-6 py-12 sm:px-12 lg:w-[34.4%] lg:min-w-[420px] lg:flex-none">
          <div className="mx-auto w-full max-w-sm lg:mx-0">
            <div className="mb-8 inline-flex rounded-tile bg-surface p-3">
              <Image
                src="/raf-consult-logo.png"
                alt="Raf Consult"
                width={67}
                height={56}
                className="h-14 w-auto object-contain"
                priority
              />
            </div>
            <h1 className="font-display text-page font-normal text-white">
              <span className="block italic">Track Intelligently</span>
              <span className="block">Now.</span>
            </h1>
            <p className="mt-3 font-mono text-sm text-white/80">Sign in to view your project updates.</p>

            {expired && <Message tone="warning" className="mt-6">{SESSION_TEXT.expiredNotice}</Message>}
            {errorMessage && (
              <Message tone="error" className="mt-6">
                {errorMessage}
              </Message>
            )}

            <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-6">
              <div>
                <label htmlFor="email" className={LABEL}>
                  Email
                </label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@rafconsult.com"
                  className="mt-2 font-mono"
                />
              </div>

              <div>
                <label htmlFor="password" className={LABEL}>
                  Password
                </label>
                <div className="relative mt-2">
                  <Input
                    id="password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="pr-12 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    className="absolute inset-y-0 right-0 inline-flex w-12 items-center justify-center rounded-control text-muted transition-colors hover:text-brand-navy"
                  >
                    <EyeIcon off={showPassword} />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <label htmlFor="remember" className="flex cursor-pointer items-center gap-2 text-sm text-white">
                  <input
                    id="remember"
                    name="remember"
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="size-4"
                  />
                  {SESSION_TEXT.rememberMeLabel}
                </label>
                <Link
                  href="/forgot-password"
                  className="text-sm font-medium text-white underline-offset-2 hover:underline"
                >
                  Forgot Password?
                </Link>
              </div>

              <Button type="submit" variant="secondary" className="w-full" loading={submitting}>
                {submitting ? 'Logging In…' : 'Log In'}
              </Button>
            </form>
          </div>
        </section>

        {/* Brand statement (desktop only) */}
        <aside className="hidden flex-1 items-center px-12 lg:flex xl:px-24">
          <div className="max-w-3xl">
            <h2 className="font-display text-6xl leading-[1.1] font-normal text-brand-navy">
              <span className="block italic">Intelligence</span>
              <span className="block">in</span>
              <span className="block font-bold">Construction</span>
            </h2>
            <p className="mt-6 max-w-xl text-sm text-body">
              A secure workspace for project stakeholders to review progress, access documents,
              and stay aligned with Raf Consult’s engineering team.
            </p>
          </div>
        </aside>
      </main>
    </div>
  );
}
