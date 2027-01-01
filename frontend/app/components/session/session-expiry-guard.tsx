'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Message } from '@/components/ui';
import { dialogClasses } from '@/components/ui/dialog';
import { useModalA11y } from '@/hooks/use-modal-a11y';
import {
  ACTIVITY_THROTTLE_MS,
  SESSION_BROADCAST_CHANNEL,
  SESSION_EXPIRED_EVENT,
  SESSION_STORAGE_ACTIVITY_KEY,
  SESSION_STORAGE_EXTEND_KEY,
  SESSION_TEXT,
  computeServerClockOffsetMs,
  formatCountdown,
  getRemainingMs,
  shouldShowWarning,
} from '@/lib/session';
import { logout } from '@/services/authService';
import { extendSession, getSessionStatus } from '@/services/sessionService';
import type { SessionBroadcastMessage, SessionStatus } from '@/types/session';

const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'] as const;
const keepOpen = () => {};

function readTime(key: string): number {
  try {
    return Number(window.localStorage.getItem(key)) || 0;
  } catch {
    return 0;
  }
}

function writeTime(key: string, at: number) {
  try {
    window.localStorage.setItem(key, String(at));
  } catch {
    // The active tab can still track activity in memory.
  }
}

export function SessionExpiryGuard() {
  const [warning, setWarning] = useState<{ remainingMs: number; idleMinutes: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const session = useRef<{ value: SessionStatus; receivedAt: number } | null>(null);
  const warningOpen = useRef(false);
  const channel = useRef<BroadcastChannel | null>(null);
  const lastActivity = useRef(0);
  const lastExtend = useRef(0);
  const lifetime = useRef<AbortController | null>(null);

  useModalA11y(warning !== null, panel, keepOpen);

  const applySession = useCallback((value: SessionStatus, receivedAt: number) => {
    const previous = session.current;
    if (previous && Date.parse(value.serverTime) < Date.parse(previous.value.serverTime)) return;
    session.current = { value, receivedAt };
    warningOpen.current = false;
    setWarning(null);
    setError(null);
  }, []);

  const refreshSession = useCallback(async (signal: AbortSignal) => {
    const value = await extendSession(signal);
    if (signal.aborted) return;
    const receivedAt = Date.now();
    applySession(value, receivedAt);
    channel.current?.postMessage({ type: 'EXTENDED', session: value, receivedAt } satisfies SessionBroadcastMessage);
  }, [applySession]);

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    const signal = controller.signal;
    const peer = typeof BroadcastChannel === 'undefined'
      ? null
      : new BroadcastChannel(SESSION_BROADCAST_CHANNEL);
    channel.current = peer;
    if (peer) {
      peer.onmessage = ({ data }: MessageEvent<SessionBroadcastMessage>) => {
        if (data?.type === 'ACTIVITY') {
          lastActivity.current = Math.max(lastActivity.current, data.at);
        }
        if (data?.type === 'EXTENDED') {
          lastExtend.current = Math.max(lastExtend.current, data.receivedAt);
          applySession(data.session, data.receivedAt);
        }
      };
    }

    let loading = false;
    const restoreStatus = async () => {
      if (loading || session.current) return;
      loading = true;
      try {
        const value = await getSessionStatus(signal);
        if (!signal.aborted) applySession(value, Date.now());
      } catch {
        // Expired responses are handled by SessionProvider. A later focus retries transport failures.
      } finally {
        loading = false;
      }
    };
    void restoreStatus();
    window.addEventListener('focus', restoreStatus);

    const tick = () => {
      const current = session.current;
      if (!current) return;
      const now = Date.now();
      const offset = computeServerClockOffsetMs(current.value.serverTime, current.receivedAt);
      const remainingMs = getRemainingMs(current.value, now, offset);
      if (remainingMs === 0) {
        session.current = null;
        window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
        return;
      }
      if (!shouldShowWarning(current.value, remainingMs)) return;
      const shared = Math.max(lastActivity.current, readTime(SESSION_STORAGE_ACTIVITY_KEY));
      if (!warningOpen.current && now - shared < ACTIVITY_THROTTLE_MS) return;
      warningOpen.current = true;
      setWarning({ remainingMs, idleMinutes: (current.value.idleTimeoutSeconds ?? 1800) / 60 });
    };
    const timer = window.setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);

    const activity = () => {
      if (!session.current || session.current.value.rememberMe || warningOpen.current) return;
      const now = Date.now();
      if (now - lastActivity.current >= 1000) {
        lastActivity.current = now;
        writeTime(SESSION_STORAGE_ACTIVITY_KEY, now);
        peer?.postMessage({ type: 'ACTIVITY', at: now } satisfies SessionBroadcastMessage);
      }
      const canExtend = () =>
        Date.now() - Math.max(lastExtend.current, readTime(SESSION_STORAGE_EXTEND_KEY)) >= ACTIVITY_THROTTLE_MS;
      if (!canExtend()) return;

      const extendFromActivity = async () => {
        if (signal.aborted || !session.current || warningOpen.current || !canExtend()) return;
        lastExtend.current = Date.now();
        writeTime(SESSION_STORAGE_EXTEND_KEY, lastExtend.current);
        await refreshSession(signal);
      };
      const extension = navigator.locks
        ? navigator.locks.request(SESSION_STORAGE_EXTEND_KEY, { ifAvailable: true }, async (lock) => {
            if (lock) await extendFromActivity();
          })
        : extendFromActivity();
      void extension.catch(() => {
        // Keep the original deadline when an activity signal fails.
      });
    };
    for (const event of ACTIVITY_EVENTS) window.addEventListener(event, activity, { passive: true });

    return () => {
      controller.abort();
      session.current = null;
      warningOpen.current = false;
      peer?.close();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('focus', restoreStatus);
      for (const event of ACTIVITY_EVENTS) window.removeEventListener(event, activity);
    };
  }, [applySession, refreshSession]);

  async function act(action: 'stay' | 'logout') {
    const signal = lifetime.current?.signal;
    if (!signal || signal.aborted) return;
    setBusy(true);
    setError(null);
    try {
      if (action === 'logout') {
        await logout();
      } else {
        await refreshSession(signal);
        if (!signal.aborted) {
          lastExtend.current = Date.now();
          writeTime(SESSION_STORAGE_EXTEND_KEY, lastExtend.current);
        }
      }
    } catch (failure) {
      if (!signal.aborted) {
        setError(failure instanceof Error ? failure.message : 'Please try again.');
      }
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  if (!warning) return null;

  return (
    <div className={dialogClasses.scrim}>
      <div
        ref={panel}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="session-warning-title"
        aria-describedby="session-warning-description"
        tabIndex={-1}
        className={dialogClasses.panel('sm')}
      >
        <h2 id="session-warning-title" className={dialogClasses.title}>{SESSION_TEXT.warningTitle}</h2>
        <p id="session-warning-description" className={dialogClasses.description}>
          {SESSION_TEXT.warningBody(warning.idleMinutes)}
        </p>
        <p role="timer" className="mt-4 rounded-control bg-amber-50 p-3 text-center font-mono text-amber-800">
          {SESSION_TEXT.countdown(formatCountdown(warning.remainingMs))}
        </p>
        {error && <Message tone="error" className="mt-4">{error}</Message>}
        <div className={dialogClasses.footer}>
          <Button variant="secondary" disabled={busy} onClick={() => void act('logout')}>{SESSION_TEXT.logOut}</Button>
          <Button disabled={busy} onClick={() => void act('stay')}>{SESSION_TEXT.stayLoggedIn}</Button>
        </div>
      </div>
    </div>
  );
}
