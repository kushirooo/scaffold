'use client';

import { Avatar, Badge, Card, CardHeader, EmptyState, tableClasses } from '@/components/ui';
import { cx } from '@/lib/cx';
import { TONE_TEXT } from '@/lib/tones';
import type { TeamWorkloadItem } from '@/types/dashboard';

export default function TeamWorkload({ items }: { items: TeamWorkloadItem[] }) {
  return (
    <Card id="team-section" aria-labelledby="team-heading">
      <CardHeader
        title="Team Workload"
        headingId="team-heading"
        description="Open and overdue tasks per worker."
        actions={
          <Badge dot={false}>
            {items.length} {items.length === 1 ? 'Worker' : 'Workers'}
          </Badge>
        }
      />

      {items.length === 0 ? (
        <EmptyState
          title="No Team Workload"
          description="Workers assigned to your projects will appear here."
        />
      ) : (
        <div className={tableClasses.bleed}>
          <table className={tableClasses.table}>
            <thead>
              <tr className={tableClasses.headRow}>
                <th className={tableClasses.th}>Worker</th>
                <th className={cx(tableClasses.th, 'text-right')}>Open Tasks</th>
                <th className={cx(tableClasses.th, 'text-right')}>Overdue</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.userId} className={tableClasses.row}>
                  <td className={tableClasses.td}>
                    <span className="flex items-center gap-3">
                      <Avatar name={item.name} size="sm" />
                      <span className="font-medium text-ink">{item.name}</span>
                    </span>
                  </td>
                  <td className={cx(tableClasses.td, tableClasses.numeric, 'text-ink')}>
                    {item.openTasks}
                  </td>
                  <td
                    className={cx(
                      tableClasses.td,
                      tableClasses.numeric,
                      item.overdueTasks > 0 ? cx('font-semibold', TONE_TEXT.danger) : 'text-ink',
                    )}
                  >
                    {item.overdueTasks}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
