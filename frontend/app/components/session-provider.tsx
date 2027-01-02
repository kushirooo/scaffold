'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getMe } from '@/services/authService';
import { isUnauthorized } from '@/lib/api';
import {
  buildExpiredLoginUrl,
  SESSION_BROADCAST_CHANNEL,
  SESSION_EXPIRED_EVENT,
  SESSION_LOGOUT_EVENT,
  SESSION_STORAGE_ACTIVITY_KEY,
  SESSION_STORAGE_EXTEND_KEY,
} from '@/lib/session';
import type { CurrentUser } from '@/types/auth';
import type { SessionBroadcastMessage } from '@/types/session';

export type SessionStatus = 'loading' | 'authenticated' | 'unauthenticated' | 'error';

export interface SessionContextValue {
  status: SessionStatus;
  user: CurrentUser | null;
  error: string | null;
  retry: () => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

const FALLBACK_ERROR = 'Unable to verify your session. Please try again.';

/**
 * Restores the session once per effect run and shares the result through
 * context.
 *
 * 401 means "not signed in" and is the only case that navigates to `/login`;
 * every other failure (network, 5xx, a 200 without a user) is surfaced as a
 * retryable error instead of being treated as a logout.
 */
export default function SessionProvider({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const router = useRouter();
  const [status, setStatus] = useState<SessionStatus>('loading');
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let ended = false;
    const channel = typeof BroadcastChannel === 'undefined'
      ? null
      : new BroadcastChannel(SESSION_BROADCAST_CHANNEL);

    function endSession(type: 'EXPIRED' | 'LOGOUT', notifyTabs: boolean) {
      if (ended) return;
      ended = true;
      setUser(null);
      setStatus('unauthenticated');
      if (notifyTabs) channel?.postMessage({ type } satisfies SessionBroadcastMessage);
      try {
        window.localStorage.removeItem(SESSION_STORAGE_ACTIVITY_KEY);
        window.localStorage.removeItem(SESSION_STORAGE_EXTEND_KEY);
      } catch {
        // Storage can be unavailable in private browsing.
      }
      const target = window.location.pathname + window.location.search;
      router.replace(type === 'EXPIRED' ? buildExpiredLoginUrl(target) : '/login');
    }

    const expire = () => endSession('EXPIRED', true);
    const logOut = () => endSession('LOGOUT', true);
    window.addEventListener(SESSION_EXPIRED_EVENT, expire);
    window.addEventListener(SESSION_LOGOUT_EVENT, logOut);
    if (channel) {
      channel.onmessage = ({ data }: MessageEvent<SessionBroadcastMessage>) => {
        if (data?.type === 'EXPIRED' || data?.type === 'LOGOUT') {
          endSession(data.type, false);
        }
      };
    }

    const restoreSession = () => {
      if (cancelled || ended) return;
      // Clear state preserved by a hidden <Activity> before reusing it: this
      // effect restarts for a re-shown tree, which may still hold the
      // 'unauthenticated' result from before login.
      setStatus('loading');
      setUser(null);
      setError(null);

      void getMe()
        .then((currentUser) => {
          if (cancelled || ended) return;
          if (!currentUser) {
            setError(FALLBACK_ERROR);
            setStatus('error');
            return;
          }
          setUser(currentUser);
          setStatus('authenticated');
        })
        .catch((failure: unknown) => {
          if (cancelled || ended) return;
          setUser(null);
          if (isUnauthorized(failure)) {
            setStatus('unauthenticated');
            // Redirect only from this fresh 401 response. Next 16 cacheComponents
            // keeps hidden route trees in a React <Activity>; on re-show, child
            // effects run before this provider's effect, so a guard-side redirect
            // could act on preserved stale state and bounce /login <-> /projects.
            const target = `${window.location.pathname}${window.location.search}`;
            router.replace(`/login?next=${encodeURIComponent(target)}`);
            return;
          }
          setError(failure instanceof Error && failure.message ? failure.message : FALLBACK_ERROR);
          setStatus('error');
        });
    };

    // Defer one microtask: React StrictMode's synchronous setup/cleanup/setup
    // cycle cancels the first schedule, so each attempt issues one request.
    queueMicrotask(restoreSession);

    return () => {
      cancelled = true;
      window.removeEventListener(SESSION_EXPIRED_EVENT, expire);
      window.removeEventListener(SESSION_LOGOUT_EVENT, logOut);
      channel?.close();
    };
  }, [attempt, router]);

  const retry = useCallback(() => {
    setAttempt((value) => value + 1);
  }, []);

  return (
    <SessionContext.Provider value={{ status, user, error, retry }}>
      {children}
    </SessionContext.Provider>
  );
}

/** Read the shared session; must be called below a `SessionProvider`. */
export function useSession(): SessionContextValue {
  const context = useContext(SessionContext);
  if (context === null) {
    throw new Error('useSession must be used within a SessionProvider');
  }
  return context;
}
