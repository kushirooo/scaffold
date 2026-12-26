'use client';

import type { ReactNode } from 'react';
import AiCreditCard from '@/components/dashboard/ai-credit-card';
import { Card, CardHeader } from '@/components/ui';
import { cx } from '@/lib/cx';
import { formatMoney } from '@/lib/format';
import { TONE_TEXT } from '@/lib/tones';
import type { SystemOverview } from '@/types/dashboard';

/** Bordered group tile inside a dashboard panel. */
const overviewTileClasses = 'rounded-card border border-outline p-4';

function OverviewRow({
  label,
  value,
  valueClassName,
}: {
  label: string;
  value: string | number;
  valueClassName?: string;
}) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-t border-divider py-2 first:border-t-0 first:pt-0">
      <dt className="text-sm text-muted">{label}</dt>
      <dd
        className={cx(
          'ml-auto whitespace-nowrap font-mono text-sm font-medium tabular-nums',
          valueClassName ?? 'text-ink',
        )}
      >
        {value}
      </dd>
    </div>
  );
}

function Tile({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={overviewTileClasses}>
      <h3 className="text-base font-semibold text-ink">{title}</h3>
      <dl className="mt-3">{children}</dl>
    </div>
  );
}

function overdueClass(count: number): string | undefined {
  return count > 0 ? cx('font-semibold', TONE_TEXT.danger) : undefined;
}

export default function SystemOverview({ overview }: { overview: SystemOverview }) {
  return (
    <Card id="system-overview-section" aria-labelledby="system-overview-heading">
      <CardHeader
        title={<span id="system-overview-heading">System Overview</span>}
        description="System-wide counts. No project records."
      />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Tile title="Users">
          <OverviewRow label="Total" value={overview.users.total} />
          <OverviewRow label="Active" value={overview.users.active} />
          <OverviewRow label="Inactive" value={overview.users.inactive} />
          <OverviewRow label="Admins" value={overview.users.byRole.ADMIN} />
          <OverviewRow label="Project Managers" value={overview.users.byRole.PROJECT_MANAGER} />
          <OverviewRow label="Workers" value={overview.users.byRole.WORKER} />
          <OverviewRow label="Viewers" value={overview.users.byRole.VIEWER} />
        </Tile>

        <Tile title="Projects">
          <OverviewRow label="Total" value={overview.projects.total} />
          <OverviewRow label="Active" value={overview.projects.byStatus.ACTIVE} />
          <OverviewRow label="On Hold" value={overview.projects.byStatus.ON_HOLD} />
          <OverviewRow label="Completed" value={overview.projects.byStatus.COMPLETED} />
          <OverviewRow label="Archived" value={overview.projects.archived} />
        </Tile>

        <Tile title="Budget">
          <OverviewRow label="Non-Archived" value={formatMoney(overview.budget.nonArchived)} />
          <OverviewRow label="Active Projects" value={formatMoney(overview.budget.active)} />
          <OverviewRow
            label="Average per Project"
            value={formatMoney(overview.budget.averagePerProject)}
          />
        </Tile>

        <Tile title="Tasks">
          <OverviewRow label="Total" value={overview.tasks.total} />
          <OverviewRow label="Completed" value={overview.tasks.completed} />
          <OverviewRow
            label="Overdue"
            value={overview.tasks.overdue}
            valueClassName={overdueClass(overview.tasks.overdue)}
          />
        </Tile>

        <Tile title="Milestones">
          <OverviewRow label="Total" value={overview.milestones.total} />
          <OverviewRow label="Completed" value={overview.milestones.completed} />
          <OverviewRow
            label="Overdue"
            value={overview.milestones.overdue}
            valueClassName={overdueClass(overview.milestones.overdue)}
          />
        </Tile>

        <AiCreditCard />
      </div>
    </Card>
  );
}
