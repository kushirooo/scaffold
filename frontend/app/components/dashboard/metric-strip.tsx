'use client';

import { Card } from '@/components/ui';
import { cx } from '@/lib/cx';
import { formatMoney } from '@/lib/format';
import { TONE_TEXT } from '@/lib/tones';
import type { DashboardMetricCard } from '@/lib/dashboard';

const COMPACT_MONEY = new Intl.NumberFormat('en-MY', {
  notation: 'compact',
  maximumFractionDigits: 2,
});

/** KPI money: large amounts shortened (`RM 1.01B`) so they fit the tile; exact value for screen readers and on hover. */
function MoneyValue({ amount }: { amount: number }) {
  const exact = formatMoney(amount);
  if (!Number.isFinite(amount) || Math.abs(amount) < 1_000_000) return <>{exact}</>;
  const sign = amount < 0 ? '-' : '';
  return (
    <span title={exact}>
      <span aria-hidden="true">
        {sign}RM {COMPACT_MONEY.format(Math.abs(amount))}
      </span>
      <span className="sr-only">{exact}</span>
    </span>
  );
}

const toneClass: Record<NonNullable<DashboardMetricCard['tone']>, string> = {
  default: 'text-ink',
  danger: TONE_TEXT.danger,
  warning: TONE_TEXT.warning,
  success: TONE_TEXT.success,
};

export default function MetricStrip({ cards }: { cards: DashboardMetricCard[] }) {
  if (cards.length === 0) return null;

  return (
    <div className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
      {cards.map((card) => (
        <Card key={card.label} as="div">
          <p className="text-xs font-semibold uppercase tracking-caps text-muted">{card.label}</p>
          <p
            className={cx(
              'mt-2 font-mono text-2xl font-semibold tabular-nums',
              toneClass[card.tone ?? 'default'],
            )}
          >
            {card.format === 'currency' ? <MoneyValue amount={Number(card.value)} /> : card.value}
          </p>
          {card.hint && <p className="mt-1 text-xs text-muted">{card.hint}</p>}
        </Card>
      ))}
    </div>
  );
}
