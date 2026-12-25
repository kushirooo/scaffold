'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type {
  SessionBroadcastMessage,
  SessionStatus,
} from '@/types/session';
import {
  ACTIVITY_THROTTLE_MS,
  SESSION_BROADCAST_CHANNEL,
  SESSION_EXPIRED_EVENT,
  SESSION_STORAGE_ACTIVITY_KEY,
  SESSION_TEXT,
  buildExpiredLoginUrl,
  computeServerClockOffsetMs,
  formatCountdown,
  getRemainingMs,
  shouldShowWarning,
} from '@/lib/session';
import {
  SessionExpiredError,
  extendSession,
  getSessionStatus,
  logoutSession,
} from '@/services/sessionService';

export function SessionExpiryGuard() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [session, setSession] = useState<SessionStatus | null>(null);
  const [remainingMs, setRemainingMs] = useState<number | null>(null);
  const [isWarningOpen, setIsWarningOpen] = useState(false);
  const [isExtending, setIsExtending] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const serverOffsetRef = useRef(0);
  const lastExtendCallRef = useRef(0);
  const warningOpenRef = useRef(false);
  const sessionRef = useRef<SessionStatus | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    warningOpenRef.current = isWarningOpen;
  }, [isWarningOpen]);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const redirectToExpiredLogin = useCallback(() => {
    const query = searchParams.toString();
    const currentPath = query ? `${pathname}?${query}` : pathname;
    router.replace(buildExpiredLoginUrl(currentPath));
  }, [pathname, router, searchParams]);

  const applyNewSession = useCallback((next: SessionStatus) => {
    serverOffsetRef.current = computeServerClockOffsetMs(
      next.serverTime,
      Date.now()
    );
    setSession(next);
    setIsWarningOpen(false);
    setRemainingMs(getRemainingMs(next, Date.now(), serverOffsetRef.current));
  }, []);

  const broadcast = useCallback((msg: SessionBroadcastMessage) => {
    try {
      channelRef.current?.postMessage(msg);
    } catch {
      // BroadcastChannel unavailable
    }
  }, []);

  // Load initial session status
  useEffect(() => {
    let active = true;
    getSessionStatus()
      .then((data) => {
        if (!active) return;
        applyNewSession(data);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof SessionExpiredError) {
          redirectToExpiredLogin();
        }
      });

    return () => {
      active = false;
    };
  }, [applyNewSession, redirectToExpiredLogin]);

  // Set up BroadcastChannel & window session-expired listener
  useEffect(() => {
    if (typeof window === 'undefined') return;

    if ('BroadcastChannel' in window) {
      const ch = new BroadcastChannel(SESSION_BROADCAST_CHANNEL);
      channelRef.current = ch;
      ch.onmessage = (event: MessageEvent<SessionBroadcastMessage>) => {
        const msg = event.data;
        if (!msg) return;
        if (msg.type === 'EXTENDED') {
          applyNewSession(msg.session);
        } else if (msg.type === 'EXPIRED') {
          redirectToExpiredLogin();
        } else if (msg.type === 'LOGOUT') {
          router.replace('/login');
        }
      };
    }

    const handleGlobalExpired = () => {
      broadcast({ type: 'EXPIRED' });
      redirectToExpiredLogin();
    };

    window.addEventListener(SESSION_EXPIRED_EVENT, handleGlobalExpired);

    return () => {
      window.removeEventListener(SESSION_EXPIRED_EVENT, handleGlobalExpired);
      channelRef.current?.close();
      channelRef.current = null;
    };
  }, [applyNewSession, broadcast, redirectToExpiredLogin, router]);

  // Countdown tick (every 1s)
  useEffect(() => {
    if (!session) return;

    const timer = window.setInterval(() => {
      const ms = getRemainingMs(session, Date.now(), serverOffsetRef.current);
      setRemainingMs(ms);

      if (ms <= 0) {
        window.clearInterval(timer);
        setIsWarningOpen(false);
        broadcast({ type: 'EXPIRED' });
        redirectToExpiredLogin();
        return;
      }

      if (shouldShowWarning(session, ms)) {
        // Check shared activity from other tabs before popping the modal
        try {
          const lastShared = Number(
            window.localStorage.getItem(SESSION_STORAGE_ACTIVITY_KEY) ?? '0'
          );
          const recentlyActiveElsewhere =
            lastShared > 0 && Date.now() - lastShared < ACTIVITY_THROTTLE_MS;
          if (!recentlyActiveElsewhere) {
            setIsWarningOpen(true);
          }
        } catch {
          setIsWarningOpen(true);
        }
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [broadcast, redirectToExpiredLogin, session]);

  // Activity tracking (throttled, disabled while warning modal is open)
  useEffect(() => {
    const events: (keyof WindowEventMap)[] = [
      'pointerdown',
      'keydown',
      'wheel',
      'touchstart',
      'scroll',
    ];

    const handleActivity = () => {
      const current = sessionRef.current;
      if (!current || current.rememberMe || warningOpenRef.current) return;

      const now = Date.now();
      try {
        window.localStorage.setItem(SESSION_STORAGE_ACTIVITY_KEY, String(now));
      } catch {
        // ignore storage errors
      }
      broadcast({ type: 'ACTIVITY', at: now });

      if (now - lastExtendCallRef.current < ACTIVITY_THROTTLE_MS) return;
      lastExtendCallRef.current = now;

      extendSession()
        .then(({ data }) => {
          applyNewSession(data);
          broadcast({ type: 'EXTENDED', session: data });
        })
        .catch((err) => {
          if (err instanceof SessionExpiredError) {
            broadcast({ type: 'EXPIRED' });
            redirectToExpiredLogin();
          }
        });
    };

    for (const evt of events) {
      window.addEventListener(evt, handleActivity, { passive: true });
    }
    return () => {
      for (const evt of events) {
        window.removeEventListener(evt, handleActivity);
      }
    };
  }, [applyNewSession, broadcast, redirectToExpiredLogin]);

  async function handleStayLoggedIn() {
    setIsExtending(true);
    try {
      const { data } = await extendSession();
      lastExtendCallRef.current = Date.now();
      applyNewSession(data);
      broadcast({ type: 'EXTENDED', session: data });
    } catch (err) {
      if (err instanceof SessionExpiredError) {
        broadcast({ type: 'EXPIRED' });
        redirectToExpiredLogin();
      }
    } finally {
      setIsExtending(false);
    }
  }

  async function handleLogout() {
    setIsLoggingOut(true);
    try {
      await logoutSession();
    } finally {
      broadcast({ type: 'LOGOUT' });
      router.replace('/login');
      setIsLoggingOut(false);
    }
  }

  if (!isWarningOpen || !session || remainingMs === null) {
    return null;
  }

  const idleMinutes = session.idleTimeoutSeconds
    ? Math.round(session.idleTimeoutSeconds / 60)
    : 30;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="session-warning-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="space-y-1.5">
          <h2
            id="session-warning-title"
            className="text-lg font-semibold text-slate-900"
          >
            {SESSION_TEXT.warningTitle}
          </h2>
          <p className="text-sm text-slate-600">
            {SESSION_TEXT.warningBody(idleMinutes)}
          </p>
        </div>

        <div className="rounded-lg bg-amber-50 px-4 py-2.5 text-center font-mono text-sm font-semibold text-amber-800">
          {SESSION_TEXT.countdown(formatCountdown(remainingMs))}
        </div>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={handleLogout}
            disabled={isLoggingOut || isExtending}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {isLoggingOut ? 'Logging out...' : SESSION_TEXT.logOut}
          </button>
          <button
            type="button"
            onClick={handleStayLoggedIn}
            disabled={isExtending || isLoggingOut}
            className="rounded-lg bg-[#08086F] px-4 py-2 text-sm font-medium text-white hover:bg-[#08086F]/90 disabled:opacity-50"
          >
            {isExtending ? 'Extending...' : SESSION_TEXT.stayLoggedIn}
          </button>
        </div>
      </div>
    </div>
  );
}