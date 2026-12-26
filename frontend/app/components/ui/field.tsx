import type { ComponentProps, ReactNode } from 'react';
import { ChevronDown, CircleAlert } from 'lucide-react';
import { cx } from '@/lib/cx';

export type FieldSize = 'default' | 'compact';

// F1 48px (forms) · F2 40px (filter bars) · F3 #7C86A6 outline · F4 16px text.
// The radius is not in CONTROL: single-line controls are pills (S1), text areas use the card radius.
const CONTROL =
  'block w-full border border-field bg-surface px-4 text-base text-ink placeholder:text-placeholder transition-colors disabled:cursor-not-allowed disabled:bg-canvas disabled:text-muted aria-[invalid=true]:border-destructive';
const HEIGHT: Record<FieldSize, string> = { default: 'h-12', compact: 'h-10' };

export function fieldClasses(size: FieldSize = 'default', className?: string): string {
  return cx(CONTROL, 'rounded-control', HEIGHT[size], className);
}

export interface InputProps extends Omit<ComponentProps<'input'>, 'size'> {
  fieldSize?: FieldSize;
  invalid?: boolean;
}

export function Input({ fieldSize = 'default', invalid, className, ...rest }: InputProps) {
  return <input aria-invalid={invalid || undefined} className={fieldClasses(fieldSize, className)} {...rest} />;
}

export interface TextareaProps extends ComponentProps<'textarea'> {
  invalid?: boolean;
}

/** Multi-line boxes cannot be pills, so they use a fixed 24px radius. */
export function Textarea({ invalid, className, rows = 4, ...rest }: TextareaProps) {
  return (
    <textarea
      rows={rows}
      aria-invalid={invalid || undefined}
      className={cx(CONTROL, 'min-h-28 rounded-field-area py-3', className)}
      {...rest}
    />
  );
}

export interface SelectProps extends Omit<ComponentProps<'select'>, 'size'> {
  fieldSize?: FieldSize;
  invalid?: boolean;
  /** Classes for the wrapper (width etc.). */
  wrapperClassName?: string;
}

export function Select({ fieldSize = 'default', invalid, className, wrapperClassName, children, ...rest }: SelectProps) {
  return (
    <div className={cx('relative', wrapperClassName)}>
      <select
        aria-invalid={invalid || undefined}
        className={fieldClasses(fieldSize, cx('cursor-pointer appearance-none pr-11', className))}
        {...rest}
      >
        {children}
      </select>
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-4 size-[18px] -translate-y-1/2 text-muted" />
    </div>
  );
}

/** F6: 14px medium label. F7: red asterisk on required fields. */
export function Label({
  required,
  className,
  children,
  ...rest
}: ComponentProps<'label'> & { required?: boolean }) {
  return (
    <label className={cx('block text-sm font-medium text-body', className)} {...rest}>
      {children}
      {required ? (
        <span aria-hidden="true" className="ml-0.5 text-destructive">
          *
        </span>
      ) : null}
    </label>
  );
}

/** F8: red message with an icon. Give it an `id` and reference it from `aria-describedby`. */
export function FieldError({ id, children, className }: { id?: string; children: ReactNode; className?: string }) {
  if (!children) return null;
  return (
    <p id={id} className={cx('mt-1.5 flex items-start gap-1.5 text-sm font-medium text-danger-text', className)}>
      <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

export function FieldHint({ id, children, className }: { id?: string; children: ReactNode; className?: string }) {
  return (
    <p id={id} className={cx('mt-1.5 text-xs text-muted', className)}>
      {children}
    </p>
  );
}

/** Label + control + hint/error with the standard 8px gap. */
export function Field({
  label,
  htmlFor,
  required,
  hint,
  hintId,
  error,
  errorId,
  className,
  children,
}: {
  label: ReactNode;
  htmlFor: string;
  required?: boolean;
  hint?: ReactNode;
  hintId?: string;
  error?: ReactNode;
  errorId?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className}>
      <Label htmlFor={htmlFor} required={required} className="mb-2">
        {label}
      </Label>
      {children}
      {error ? <FieldError id={errorId}>{error}</FieldError> : hint ? <FieldHint id={hintId}>{hint}</FieldHint> : null}
    </div>
  );
}
