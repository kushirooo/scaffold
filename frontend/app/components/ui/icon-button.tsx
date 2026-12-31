import type { ComponentProps } from 'react';
import { cx } from '@/lib/cx';

export interface IconButtonProps extends Omit<ComponentProps<'button'>, 'aria-label'> {
  /** Accessible name; required because the button shows only an icon. */
  label: string;
  variant?: 'plain' | 'outline' | 'on-dark';
}

const VARIANTS = {
  plain: 'text-muted hover:bg-brand-navy/10 hover:text-brand-navy',
  outline: 'border border-outline bg-surface text-body hover:bg-canvas hover:text-brand-navy',
  'on-dark': 'text-white hover:bg-white/15',
} as const;

/** B7: 44px circular icon-only button (close X, bell, more, view toggles). */
export function iconButtonClasses(variant: IconButtonProps['variant'] = 'plain', className?: string) {
  return cx(
    'inline-flex size-11 shrink-0 items-center justify-center rounded-control transition-colors disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:size-5',
    VARIANTS[variant],
    className,
  );
}

export function IconButton({ label, variant = 'plain', className, type = 'button', ...rest }: IconButtonProps) {
  return <button type={type} aria-label={label} title={label} className={iconButtonClasses(variant, className)} {...rest} />;
}
