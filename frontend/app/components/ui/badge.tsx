import type { ReactNode } from 'react';
import { cx } from '@/lib/cx';
import { TONE_BADGE, TONE_DOT, type Tone } from '@/lib/tones';

/** X1: pill · dot · mono 12px. Pick the tone from lib/tones.ts. */
export function badgeClasses(tone: Tone, className?: string) {
  return cx(
    'inline-flex items-center gap-1.5 whitespace-nowrap rounded-badge px-2.5 py-1 font-mono text-xs font-medium',
    TONE_BADGE[tone],
    className,
  );
}

export function Badge({
  tone = 'neutral',
  dot = true,
  className,
  children,
}: {
  tone?: Tone;
  dot?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span className={badgeClasses(tone, className)}>
      {dot ? <span aria-hidden="true" className={cx('size-1.5 shrink-0 rounded-full', TONE_DOT[tone])} /> : null}
      {children}
    </span>
  );
}

/** Categorical badge (no dot), e.g. a delay category; pass a CATEGORY_BADGE entry. */
export function CategoryBadge({ classes, children, className }: { classes: string; children: ReactNode; className?: string }) {
  return (
    <span className={cx('inline-flex items-center whitespace-nowrap rounded-badge px-2.5 py-1 font-mono text-xs font-medium', classes, className)}>
      {children}
    </span>
  );
}
