'use client';

import Link from 'next/link';
import { Badge, Card, CardHeader, EmptyState, tileClasses } from '@/components/ui';
import { cx } from '@/lib/cx';
import { formatDate } from '@/lib/format';
import { TONE_TEXT } from '@/lib/tones';
import type { EquipmentUsage } from '@/types/dashboard';

const overlineClasses = 'mb-2 text-xs font-semibold uppercase tracking-caps text-muted';

function Stat({ label, value, tone }: { label: string; value: number; tone?: 'danger' | 'warning' }) {
  const toneClass = tone && value > 0 ? TONE_TEXT[tone] : 'text-ink';

  return (
    <div className={tileClasses({ className: 'bg-canvas' })}>
      <p className="text-xs text-muted">{label}</p>
      <p className={cx('mt-1 font-mono text-xl font-semibold tabular-nums', toneClass)}>{value}</p>
    </div>
  );
}

export default function EquipmentUsage({ usage }: { usage: EquipmentUsage }) {
  return (
    <Card id="equipment-section" aria-labelledby="equipment-heading">
      <CardHeader
        title="Equipment Usage"
        headingId="equipment-heading"
        description="Whole inventory and open assignments on your projects."
        actions={<Badge dot={false}>{usage.myProjects.assigned} Assigned</Badge>}
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <p className={overlineClasses}>Inventory</p>
          <div className="grid grid-cols-2 gap-2">
            <Stat label="Total" value={usage.inventory.total} />
            <Stat label="Available" value={usage.inventory.available} />
            <Stat label="In Use" value={usage.inventory.inUse} />
            <Stat label="Maintenance" value={usage.inventory.maintenance} />
          </div>
        </div>
        <div>
          <p className={overlineClasses}>My Projects</p>
          <div className="grid grid-cols-2 gap-2">
            <Stat label="Assigned" value={usage.myProjects.assigned} />
            <Stat label="Overdue" value={usage.myProjects.overdue} tone="danger" />
            <Stat label="Due Soon" value={usage.myProjects.dueSoon} tone="warning" />
          </div>
        </div>
      </div>

      <div className="mt-6 border-t border-edge pt-4">
        <p className={overlineClasses}>Needs Attention</p>
        {usage.attention.length === 0 ? (
          <EmptyState title="No Equipment Needs Attention" />
        ) : (
          <ul className="divide-y divide-edge">
            {usage.attention.map((item) => (
              <li key={item.assignmentId}>
                <Link
                  href={`/projects/${encodeURIComponent(item.projectId)}`}
                  className="-mx-3 flex items-center justify-between gap-3 rounded-tile px-3 py-3 transition-colors hover:bg-canvas"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-ink">
                      {item.equipmentName}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-muted">
                      {item.projectName} · Checked out by {item.checkedOutByName}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    {item.isOverdue && <Badge tone="danger">Overdue</Badge>}
                    <span
                      className={cx(
                        'font-mono text-xs tabular-nums',
                        item.isOverdue ? cx('font-semibold', TONE_TEXT.danger) : 'text-body',
                      )}
                    >
                      {formatDate(item.expectedReturnDate)}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
