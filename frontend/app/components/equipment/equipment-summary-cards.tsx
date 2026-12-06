import { Icon } from '@/components/equipment/equipment-icons';

export interface EquipmentTotals {
  total: number;
  available: number;
  inUse: number;
  maintenance: number;
  decommissioned: number;
  /** Number of equipment records (the other figures are unit sums). */
  items: number;
}

type Tone = 'blue' | 'green' | 'amber' | 'purple' | 'gray';

const TONES: Record<Tone, string> = {
  blue: 'bg-blue-50 text-blue-700',
  green: 'bg-emerald-50 text-emerald-700',
  amber: 'bg-amber-50 text-amber-700',
  purple: 'bg-violet-50 text-violet-700',
  gray: 'bg-slate-100 text-slate-600',
};

function StatCard({
  label,
  value,
  items,
  tone,
}: {
  label: string;
  value: number;
  items?: number;
  tone: Tone;
}) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-500">{label}</p>
          <p className="mt-2 text-3xl font-bold tracking-tight text-[#142b50]">
            {value}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {items === undefined
              ? 'units'
              : `units · ${items} ${items === 1 ? 'item' : 'items'}`}
          </p>
        </div>
        <div
          className={`flex h-11 w-11 items-center justify-center rounded-full ${TONES[tone]}`}
        >
          <Icon name="box" className="h-5 w-5" />
        </div>
      </div>
    </article>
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
      className="mb-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-5"
    >
      <StatCard
        label="Total Equipment"
        value={totals.total}
        items={totals.items}
        tone="blue"
      />
      <StatCard label="Available" value={totals.available} tone="green" />
      <StatCard label="In Use" value={totals.inUse} tone="amber" />
      <StatCard label="Maintenance" value={totals.maintenance} tone="purple" />
      <StatCard
        label="Decommissioned"
        value={totals.decommissioned}
        tone="gray"
      />
    </section>
  );
}
