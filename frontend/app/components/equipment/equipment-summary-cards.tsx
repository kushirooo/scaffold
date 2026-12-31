import { Card } from '@/components/ui';
import { cx } from '@/lib/cx';
import { EQUIPMENT_STATUS_TONE, TONE_DOT, type Tone } from '@/lib/tones';

export interface EquipmentTotals {
  total: number;
  available: number;
  inUse: number;
  maintenance: number;
  decommissioned: number;
  /** Number of equipment records (the other figures are unit sums). */
  items: number;
}

function StatCard({
  label,
  value,
  items,
  tone,
}: {
  label: string;
  value: number;
  items?: number;
  /** Status tone for the dot next to the label; none for the total. */
  tone?: Tone;
}) {
  return (
    <Card as="article">
      <p className="flex items-center gap-2 text-sm font-medium text-muted">
        {tone ? (
          <span
            aria-hidden="true"
            className={cx('size-2 shrink-0 rounded-full', TONE_DOT[tone])}
          />
        ) : null}
        {label}
      </p>
      <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-ink">
        {value}
      </p>
      <p className="mt-1 text-xs text-muted">
        {items === undefined
          ? 'units'
          : `units · ${items} ${items === 1 ? 'item' : 'items'}`}
      </p>
    </Card>
  );
}

export default function EquipmentSummaryCards({
  totals,
}: {
  totals: EquipmentTotals;
}) {
  return (
    <section
      aria-label="Equipment inventory summary"
      className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-5"
    >
      <StatCard
        label="Total Equipment"
        value={totals.total}
        items={totals.items}
      />
      <StatCard
        label="Available"
        value={totals.available}
        tone={EQUIPMENT_STATUS_TONE.AVAILABLE}
      />
      <StatCard
        label="In Use"
        value={totals.inUse}
        tone={EQUIPMENT_STATUS_TONE.IN_USE}
      />
      <StatCard
        label="Maintenance"
        value={totals.maintenance}
        tone={EQUIPMENT_STATUS_TONE.MAINTENANCE}
      />
      <StatCard
        label="Decommissioned"
        value={totals.decommissioned}
        tone={EQUIPMENT_STATUS_TONE.DECOMMISSIONED}
      />
    </section>
  );
}
