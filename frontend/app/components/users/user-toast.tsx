'use client';

import { useEffect, useState } from 'react';
import { Check, CircleAlert, Info, X, type LucideIcon } from 'lucide-react';
import { Button, IconButton } from '@/components/ui';
import type { ToastKind } from '@/types/users';

export interface UserToastState {
  id: string;
  kind: ToastKind;
  title: string;
  message?: string;
  /** Optional action, e.g. "Resend welcome email" / "Retry resend". */
  retry?: { label: string; run: () => void | Promise<void> };
}

/** P5: white card with a 1px tone edge and a 32px round icon well. */
const PALETTE: Record<ToastKind, { edge: string; well: string; Icon: LucideIcon }> = {
  success: { edge: 'border-success-edge', well: 'bg-success-fill text-success-text', Icon: Check },
  error: { edge: 'border-danger-edge', well: 'bg-danger-fill text-danger-text', Icon: CircleAlert },
  info: { edge: 'border-info-edge', well: 'bg-info-fill text-info-text', Icon: Info },
};

interface UserToastProps {
  toast: UserToastState;
  onDismiss: () => void;
}

/**
 * Single US02 notification. Success/info dismiss themselves; an error with a
 * retry action stays until the admin dismisses it or retries.
 */
export default function UserToast({ toast, onDismiss }: UserToastProps) {
  const { id, kind, retry } = toast;
  const [retrying, setRetrying] = useState(false);
  const palette = PALETTE[kind];
  const ToastIcon = palette.Icon;
  const persistent = kind === 'error' && retry !== undefined;

  useEffect(() => {
    if (persistent) return;
    const timeout = window.setTimeout(onDismiss, kind === 'success' ? 6000 : 8000);
    return () => window.clearTimeout(timeout);
  }, [id, kind, persistent, onDismiss]);

  const handleRetry = async () => {
    if (!retry || retrying) return;
    setRetrying(true);
    try {
      await retry.run();
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div className="pointer-events-none fixed right-4 top-4 z-60 w-[calc(100%-2rem)] max-w-md sm:right-6 sm:top-6">
      <div
        className={`pointer-events-auto rounded-toast border bg-surface p-4 shadow-card ${palette.edge}`}
        role={kind === 'error' ? 'alert' : 'status'}
        aria-live={kind === 'error' ? 'assertive' : 'polite'}
      >
        <div className="flex items-start gap-3">
          <span
            className={`flex size-8 shrink-0 items-center justify-center rounded-full ${palette.well}`}
            aria-hidden="true"
          >
            <ToastIcon className="size-4" aria-hidden="true" />
          </span>

          <div className="min-w-0 flex-1 pt-1">
            <p className="text-sm font-semibold text-ink">{toast.title}</p>
            {toast.message ? <p className="mt-1 text-sm text-body">{toast.message}</p> : null}

            {retry ? (
              <Button
                variant="secondary"
                size="compact"
                onClick={() => void handleRetry()}
                loading={retrying}
                className="mt-3"
              >
                {retrying ? 'Sending…' : retry.label}
              </Button>
            ) : null}
          </div>

          <IconButton
            label="Dismiss notification"
            onClick={onDismiss}
            disabled={retrying}
            className="-mr-2 -mt-2"
          >
            <X aria-hidden="true" />
          </IconButton>
        </div>
      </div>
    </div>
  );
}
