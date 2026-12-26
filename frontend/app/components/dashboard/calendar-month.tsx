'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Badge, Button, Card, CardHeader } from '@/components/ui';
import { cx } from '@/lib/cx';
import { formatDate, formatMonthYear } from '@/lib/format';
import { TONE_BADGE, TONE_DOT, TONE_TEXT } from '@/lib/tones';
import {
  buildMonthGrid,
  defaultSelectedDay,
  getDeadlineItemHref,
  groupCalendarItems,
  type CalendarDay,
} from '@/lib/dashboard';
import type { CalendarSection, DashboardDeadlineItem, DeadlineItemType } from '@/types/dashboard';
import { HealthBadge } from './badges';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const DEADLINE_TYPE_LABELS: Record<DeadlineItemType, string> = {
  TASK: 'Task',
  MILESTONE: 'Milestone',
};

function formatSelectedDay(day: string): string {
  const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' }).format(
    new Date(`${day}T00:00:00.000Z`),
  );
  return `${weekday}, ${formatDate(day)}`;
}

/** One compact deadline row: title + project on the left, health and date on the right. */
export function DeadlineRow({ item }: { item: DashboardDeadlineItem }) {
  return (
    <Link
      href={getDeadlineItemHref(item)}
      className="-mx-3 flex items-center justify-between gap-3 rounded-message px-3 py-3 transition-colors hover:bg-canvas"
    >
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold text-ink">{item.title}</span>
        <span className="mt-0.5 block truncate text-xs text-muted">
          {DEADLINE_TYPE_LABELS[item.type] ?? item.type} · {item.projectName}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        <HealthBadge status={item.healthStatus} />
        <span
          className={cx(
            'text-xs',
            item.isOverdue ? cx('font-semibold', TONE_TEXT.danger) : 'text-body',
          )}
        >
          {item.isOverdue && 'Overdue · '}
          <span className="font-mono tabular-nums">{formatDate(item.date)}</span>
        </span>
      </span>
    </Link>
  );
}

/** A divided list of deadline rows. */
export function DeadlineList({ items }: { items: DashboardDeadlineItem[] }) {
  return (
    <ul className="divide-y divide-divider">
      {items.map((item) => (
        <li key={`${item.type}-${item.id}`}>
          <DeadlineRow item={item} />
        </li>
      ))}
    </ul>
  );
}

export default function CalendarMonth({
  calendar,
  today,
}: {
  calendar: CalendarSection;
  today: string;
}) {
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const days = useMemo(() => buildMonthGrid(calendar.month, today), [calendar.month, today]);
  const byDate = useMemo(() => groupCalendarItems(calendar.items), [calendar.items]);
  const fallbackDay = defaultSelectedDay(calendar.month, calendar.items, today);
  const activeDay =
    selectedDay && selectedDay.slice(0, 7) === calendar.month ? selectedDay : fallbackDay;
  const weeks = useMemo<CalendarDay[][]>(() => {
    const rows: CalendarDay[][] = [];
    for (let index = 0; index < days.length; index += 7) {
      const week = days.slice(index, index + 7);
      // Skip trailing weeks that hold no day of this month.
      if (week.some((day) => day.inMonth)) rows.push(week);
    }
    return rows;
  }, [days]);
  const selectedItems = byDate[activeDay] ?? [];
  const monthLabel = formatMonthYear(calendar.month);

  return (
    <Card id="calendar-section" aria-labelledby="calendar-heading">
      <CardHeader
        title={<span id="calendar-heading">Calendar</span>}
        description={monthLabel}
        actions={
          <>
            <Badge dot={false}>
              {calendar.items.length} {calendar.items.length === 1 ? 'Deadline' : 'Deadlines'}
            </Badge>
            <Button variant="secondary" size="compact" onClick={() => setSelectedDay(null)}>
              Today
            </Button>
          </>
        }
      />

      <table className="w-full table-fixed border-separate border-spacing-1">
        <caption className="sr-only">{monthLabel}</caption>
        <thead>
          <tr>
            {WEEKDAYS.map((label) => (
              <th
                key={label}
                scope="col"
                className="pb-1 text-center font-mono text-xs font-medium uppercase tracking-caps text-muted"
              >
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, weekIndex) => (
            <tr key={`week-${weekIndex}`}>
              {week.map((day) => {
                const items = byDate[day.date] ?? [];
                const hasOverdue = items.some((item) => item.isOverdue);

                if (!day.inMonth) {
                  return (
                    <td key={day.date} className="h-16 p-0 align-top sm:h-24">
                      <span className="block p-1 font-mono text-xs text-placeholder sm:p-2">
                        {day.dayOfMonth}
                      </span>
                    </td>
                  );
                }

                const selected = day.date === activeDay;

                return (
                  <td key={day.date} className="h-16 p-0 align-top sm:h-24">
                    <button
                      type="button"
                      onClick={() => setSelectedDay(day.date)}
                      aria-pressed={selected}
                      aria-label={`${day.date}, ${items.length} deadline${items.length === 1 ? '' : 's'}`}
                      className={cx(
                        'flex h-full w-full flex-col items-stretch rounded-message border p-1 text-left transition-colors sm:p-2',
                        selected
                          ? 'border-brand-navy bg-brand-navy text-white'
                          : hasOverdue
                            ? 'border-danger-edge bg-danger-box hover:border-brand-navy/40'
                            : 'border-divider bg-surface hover:border-brand-navy/40 hover:bg-canvas',
                      )}
                    >
                      <span
                        className={cx(
                          'inline-flex size-6 items-center justify-center self-start rounded-full font-mono text-xs font-semibold tabular-nums',
                          day.isToday
                            ? selected
                              ? 'bg-surface text-brand-navy'
                              : 'bg-brand-navy text-white'
                            : selected
                              ? 'text-white'
                              : 'text-ink',
                        )}
                      >
                        {day.dayOfMonth}
                      </span>

                      {/* Titles on desktop. Dots on mobile. */}
                      <span className="mt-1 hidden min-w-0 flex-col gap-0.5 sm:flex">
                        {items.slice(0, 2).map((item) => (
                          <span
                            key={`${item.type}-${item.id}`}
                            className={cx(
                              'truncate rounded-badge px-2 text-xs',
                              item.isOverdue
                                ? TONE_BADGE.danger
                                : selected
                                  ? 'bg-surface text-ink'
                                  : 'bg-canvas text-body',
                            )}
                          >
                            {item.title}
                          </span>
                        ))}
                        {items.length > 2 && (
                          <span
                            className={cx(
                              'px-1 font-mono text-xs',
                              selected ? 'text-white' : 'text-muted',
                            )}
                          >
                            +{items.length - 2}
                          </span>
                        )}
                      </span>
                      <span className="mt-1 flex justify-center sm:hidden">
                        {items.length > 0 && (
                          <span
                            aria-hidden="true"
                            className={cx(
                              'size-1.5 rounded-full',
                              hasOverdue
                                ? TONE_DOT.danger
                                : selected
                                  ? 'bg-surface'
                                  : 'bg-brand-navy',
                            )}
                          />
                        )}
                      </span>
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-6 border-t border-divider pt-4">
        <h3 className="text-base font-semibold text-ink">{formatSelectedDay(activeDay)}</h3>

        {selectedItems.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No deadlines on this day.</p>
        ) : (
          <div className="mt-1">
            <DeadlineList items={selectedItems} />
          </div>
        )}
      </div>
    </Card>
  );
}
