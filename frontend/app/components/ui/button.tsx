import type { ComponentProps, ReactNode } from 'react';
import { cx } from '@/lib/cx';
import { Spinner } from './spinner';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'danger-soft' | 'ghost';
export type ButtonSize = 'default' | 'compact';

const BASE =
  'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-control font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 [&_svg]:size-[18px] [&_svg]:shrink-0';

// B1 default 44px, B2 compact 36px; labels 14px semibold (B3).
const SIZES: Record<ButtonSize, string> = {
  default: 'h-11 px-5 text-sm',
  compact: 'h-9 px-4 text-sm',
};

// B4 secondary: white, navy text, brand outline. B5: soft red to start, solid red to confirm.
const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-brand-navy text-white hover:bg-brand-navy-raised',
  secondary: 'border border-outline bg-surface text-brand-navy hover:bg-canvas',
  danger: 'bg-destructive text-white hover:bg-destructive-hover',
  'danger-soft': 'border border-danger-edge bg-danger-box text-danger-text hover:bg-danger-fill',
  ghost: 'text-brand-navy hover:bg-brand-navy/10',
};

export function buttonClasses({
  variant = 'primary',
  size = 'default',
  className,
}: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}): string {
  return cx(BASE, SIZES[size], VARIANTS[variant], className);
}

export interface ButtonProps extends ComponentProps<'button'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Leading icon, e.g. `<Plus aria-hidden />` (B10: plus icon + label). */
  icon?: ReactNode;
  /** Shows a spinner, keeps the label, and disables the button. */
  loading?: boolean;
}

export function Button({
  variant,
  size,
  icon,
  loading = false,
  className,
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClasses({ variant, size, className })}
      {...rest}
    >
      {loading ? <Spinner /> : icon}
      {children}
    </button>
  );
}
