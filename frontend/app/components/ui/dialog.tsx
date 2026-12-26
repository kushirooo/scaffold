'use client';

import { useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useModalA11y } from '@/hooks/use-modal-a11y';
import { cx } from '@/lib/cx';
import { IconButton } from './icon-button';

export type DialogSize = 'sm' | 'md' | 'lg';

/** 448px confirm · 576px form · 768px wide (history tables). */
const WIDTH: Record<DialogSize, string> = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl' };

/** Class names for dialogs that keep their own structure. */
export const dialogClasses = {
  scrim: 'fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-scrim p-4',
  panel: (size: DialogSize = 'md') =>
    cx('relative my-auto max-h-[calc(100dvh-2rem)] w-full overflow-y-auto rounded-card bg-surface p-6 shadow-modal', WIDTH[size]),
  header: 'mb-5 flex items-start gap-4',
  title: 'text-xl font-semibold text-ink',
  description: 'mt-1 text-sm text-muted',
  footer: 'mt-6 flex flex-wrap items-center justify-end gap-3',
} as const;

/** B6: 44px X icon button in the dialog header. */
export function DialogCloseButton({ onClose, disabled, label = 'Close' }: { onClose: () => void; disabled?: boolean; label?: string }) {
  return (
    <IconButton label={label} onClick={onClose} disabled={disabled} className="-mt-2 -mr-2">
      <X aria-hidden="true" />
    </IconButton>
  );
}

/**
 * Standard dialog: scrim (S7), 24px panel (S2) with the modal shadow, 20px title (T4),
 * 44px close button (B6), right-aligned footer. Focus trap and Escape via useModalA11y.
 */
export function Dialog({
  open,
  onClose,
  title,
  titleId,
  description,
  size = 'md',
  footer,
  closeDisabled,
  closeOnScrim = false,
  closeLabel = 'Close',
  role = 'dialog',
  className,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  titleId: string;
  description?: ReactNode;
  size?: DialogSize;
  footer?: ReactNode;
  closeDisabled?: boolean;
  /** Close when the backdrop itself is pressed (ignored while closeDisabled). */
  closeOnScrim?: boolean;
  /** Accessible name of the X button. */
  closeLabel?: string;
  role?: 'dialog' | 'alertdialog';
  className?: string;
  children?: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  useModalA11y(open, panelRef, onClose);
  if (!open) return null;
  const descriptionId = description ? `${titleId}-description` : undefined;
  return (
    <div
      className={dialogClasses.scrim}
      role="presentation"
      onMouseDown={
        closeOnScrim
          ? (event) => {
              if (event.target === event.currentTarget && !closeDisabled) onClose();
            }
          : undefined
      }
    >
      <div
        ref={panelRef}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className={cx(dialogClasses.panel(size), className)}
      >
        <div className={dialogClasses.header}>
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className={dialogClasses.title}>
              {title}
            </h2>
            {description ? (
              <p id={descriptionId} className={dialogClasses.description}>
                {description}
              </p>
            ) : null}
          </div>
          <DialogCloseButton onClose={onClose} disabled={closeDisabled} label={closeLabel} />
        </div>
        {children}
        {footer ? <div className={dialogClasses.footer}>{footer}</div> : null}
      </div>
    </div>
  );
}
