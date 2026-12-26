'use client';

import { useEffect, useMemo, useState } from 'react';
import type { DelayAnalyticsData } from '@/types/delay';
import { fetchProjectDelayAnalytics } from '@/services/delayService';
import {
  DELAY_CATEGORY_BADGE,
  DELAY_CATEGORY_LABELS,
  DELAY_CATEGORY_ORDER,
  formatMonthLabel,
  niceAxisTicks,
  pluralize,
} from '@/lib/delays';
import {
  Card,
  CardHeader,
  CategoryBadge,
  EmptyState,
  Message,
  SkeletonBlock,
  sectionTitleClasses,
  tableClasses,
} from '@/components/ui';
import { cx } from '@/lib/cx';

interface DelayAnalyticsProps {
  projectId: string;
  refreshKey?: number;
}

const TARGET_TYPE_LABELS = { TASK: 'Task', MILESTONE: 'Milestone' } as const;

/** Chart series colours (decision C5). */
const CHART_TASK = 'var(--color-chart-1)';
const CHART_MILESTONE = 'var(--color-chart-2)';
const AXIS_TEXT = 'var(--color-muted)';

export default function DelayAnalytics({
  projectId,
  refreshKey = 0,
}: DelayAnalyticsProps) {
  const [data, setData] = useState<DelayAnalyticsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Key of the last finished request; loading is whenever it lags behind the current key.
  const requestKey = `${projectId}:${refreshKey}`;
  const [settledKey, setSettledKey] = useState<string | null>(null);
  const loading = settledKey !== requestKey;

  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;

    fetchProjectDelayAnalytics(projectId)
      .then((result) => {
        if (!cancelled) {
          setData(result);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load delay analytics.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setSettledKey(requestKey);
      });

    return () => {
      cancelled = true;
    };
  }, [projectId, requestKey]);

  const view = useMemo(() => {
    if (!data) return null;
    const total = data.totalDelayLogs;
    const countOf = (type: 'TASK' | 'MILESTONE') =>
      data.targetTypeCounts.find((item) => item.targetType === type)?.count ??
      0;
    const taskDelays = countOf('TASK');
    const milestoneDelays = countOf('MILESTONE');

    const categories = DELAY_CATEGORY_ORDER.map((category) => ({
      category,
      label: DELAY_CATEGORY_LABELS[category],
      count:
        data.categoryCounts.find((item) => item.category === category)?.count ??
        0,
    }));

    const months = data.monthlyTrend.map((item) => ({
      ...item,
      label: formatMonthLabel(item.month),
    }));
    const ticks = niceAxisTicks(Math.max(0, ...months.map((m) => m.count)));
    const axisMax = ticks[ticks.length - 1];
    const points = months.map((m, index) => ({
      x: 60 + index * 96,
      y: 190 - (m.count / axisMax) * 150,
    }));

    return {
      total,
      taskDelays,
      milestoneDelays,
      categories,
      categoryMax: Math.max(1, ...categories.map((c) => c.count)),
      topCategory:
        total > 0
          ? categories.reduce((a, b) => (b.count > a.count ? b : a))
          : null,
      months,
      ticks,
      axisMax,
      points,
      polyline: points.map((p) => `${p.x},${p.y}`).join(' '),
      monthlyLabel: `Delays per month: ${months.map((m) => `${m.label} ${m.count}`).join(', ')}`,
    };
  }, [data]);

  if (loading) {
    return (
      <Card>
        <SkeletonBlock label="Loading delay analytics…" lines={4} />
      </Card>
    );
  }

  if (error || !data || !view) {
    return (
      <Card>
        <CardHeader title="Delay Analytics" />
        <Message tone="error">{error ?? 'Unable to load delay analytics.'}</Message>
      </Card>
    );
  }

  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const taskPct = view.total > 0 ? (view.taskDelays / view.total) * 100 : 0;
  const milestonePct =
    view.total > 0 ? (view.milestoneDelays / view.total) * 100 : 0;
  const taskArc = (taskPct / 100) * circumference;
  const milestoneArc = (milestonePct / 100) * circumference;
  const typeLabel = `Task delays: ${view.taskDelays}, milestone delays: ${view.milestoneDelays}`;

  return (
    <section className="space-y-6">
      <div>
        <h2 className={sectionTitleClasses}>Delay Analytics</h2>
        <p className="mt-1 text-sm text-muted">
          Overview of project delay patterns and contributing causes.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-4">
        <Card as="article">
          <p className="text-xs font-medium uppercase tracking-caps text-muted">Total Delays</p>
          <p className="mt-3 font-mono text-3xl font-semibold tabular-nums text-ink">{view.total}</p>
          <p className="mt-2 text-xs text-muted">Recorded delay entries</p>
        </Card>
        <Card as="article">
          <p className="text-xs font-medium uppercase tracking-caps text-muted">Task Delays</p>
          <p className="mt-3 font-mono text-3xl font-semibold tabular-nums text-ink">{view.taskDelays}</p>
          <p className="mt-2 text-xs text-muted">Delays associated with tasks</p>
        </Card>
        <Card as="article">
          <p className="text-xs font-medium uppercase tracking-caps text-muted">Milestone Delays</p>
          <p className="mt-3 font-mono text-3xl font-semibold tabular-nums text-ink">{view.milestoneDelays}</p>
          <p className="mt-2 text-xs text-muted">Delays associated with milestones</p>
        </Card>
        <Card as="article">
          <p className="text-xs font-medium uppercase tracking-caps text-muted">Most Common Category</p>
          <p className="mt-3 text-lg font-semibold text-ink">
            {view.topCategory ? view.topCategory.label : 'No data'}
          </p>
          <p className="mt-2 text-xs text-muted">Based on recorded delay entries</p>
        </Card>
      </div>

      <Card>
        <CardHeader
          as="h3"
          title="Delay Trends"
          description="Monthly delay records over the last six calendar months."
        />

        <div className="w-full overflow-x-auto">
          <svg
            viewBox="0 0 600 245"
            className="w-full min-w-[500px] font-mono"
            role="img"
            aria-label={view.monthlyLabel}
          >
            {view.ticks.map((tick) => {
              const y = 190 - (tick / view.axisMax) * 150;
              return (
                <g key={tick}>
                  <line
                    x1="60"
                    y1={y}
                    x2="540"
                    y2={y}
                    stroke="var(--color-divider)"
                    strokeDasharray="4 4"
                  />
                  <text x="45" y={y + 4} textAnchor="end" fontSize="11" fill={AXIS_TEXT}>
                    {tick}
                  </text>
                </g>
              );
            })}

            <polyline
              points={view.polyline}
              fill="none"
              stroke={CHART_TASK}
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {view.points.map((point, index) => (
              <circle
                key={view.months[index].month}
                cx={point.x}
                cy={point.y}
                r="5"
                fill={CHART_TASK}
                stroke="var(--color-surface)"
                strokeWidth="2"
              />
            ))}

            {view.months.map((month, index) => (
              <text
                key={month.month}
                x={60 + index * 96}
                y="220"
                textAnchor="middle"
                fontSize="11"
                fill={AXIS_TEXT}
              >
                {month.label}
              </text>
            ))}
          </svg>
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-divider pt-4">
          <span className="text-xs text-muted">Total records in displayed period</span>
          <span className="font-mono text-sm font-semibold tabular-nums text-ink">
            {view.months.reduce((sum, m) => sum + m.count, 0)}
          </span>
        </div>
      </Card>

      <Card>
        <CardHeader
          as="h3"
          title="Target Type Breakdown"
          description="Comparison of delays recorded against tasks and milestones."
        />

        <div className="flex flex-col items-center gap-8 sm:flex-row sm:justify-center">
          <div className="relative size-48 shrink-0">
            <svg viewBox="0 0 120 120" className="size-full" role="img" aria-label={typeLabel}>
              <circle
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                stroke="var(--color-divider)"
                strokeWidth="16"
              />
              {view.total > 0 && (
                <>
                  <circle
                    cx="60"
                    cy="60"
                    r={radius}
                    fill="none"
                    stroke={CHART_TASK}
                    strokeWidth="16"
                    strokeDasharray={`${taskArc} ${circumference}`}
                    transform="rotate(-90 60 60)"
                  />
                  <circle
                    cx="60"
                    cy="60"
                    r={radius}
                    fill="none"
                    stroke={CHART_MILESTONE}
                    strokeWidth="16"
                    strokeDasharray={`${milestoneArc} ${circumference}`}
                    strokeDashoffset={-taskArc}
                    transform="rotate(-90 60 60)"
                  />
                </>
              )}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-mono text-3xl font-semibold tabular-nums text-ink">{view.total}</span>
              <span className="text-xs text-muted">Total Delays</span>
            </div>
          </div>

          <div className="w-full max-w-xs space-y-4">
            {[
              { label: 'Task Delays', count: view.taskDelays, pct: taskPct, swatch: 'bg-chart-1' },
              {
                label: 'Milestone Delays',
                count: view.milestoneDelays,
                pct: milestonePct,
                swatch: 'bg-chart-2',
              },
            ].map((row) => (
              <div key={row.label} className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span aria-hidden="true" className={cx('size-3 rounded-full', row.swatch)} />
                  <span className="text-sm text-body">{row.label}</span>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <p className="font-semibold text-ink">{row.count}</p>
                  <p className="text-xs text-muted">{row.pct.toFixed(1)}%</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader
          as="h3"
          title="Delay Categories"
          description="Distribution of delays across the six recorded categories."
        />

        <div className="space-y-4">
          {view.categories.map((item) => (
            <div key={item.category}>
              <div className="mb-2 flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-body">{item.label}</span>
                <span className="font-mono text-sm font-semibold tabular-nums text-ink">{item.count}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-divider">
                <div
                  className="h-full rounded-full bg-chart-1 transition-all duration-200"
                  style={{ width: `${(item.count / view.categoryMax) * 100}%` }}
                />
              </div>
            </div>
          ))}
        </div>

        {view.total === 0 && (
          <p className="mt-4 text-center text-sm text-muted">No delay records available for analysis.</p>
        )}
      </Card>

      <Card>
        <CardHeader
          as="h3"
          title="Recurring Patterns"
          description="Category and target type combinations that keep coming back."
        />

        {data.recurringPatterns.length === 0 ? (
          <EmptyState title="No Recurring Patterns Yet" />
        ) : (
          <ul className="space-y-3">
            {data.recurringPatterns.map((pattern) => (
              <li
                key={`${pattern.category}:${pattern.targetType}`}
                className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-outline px-4 py-3"
              >
                <div className="flex flex-wrap items-center gap-3">
                  <CategoryBadge classes={DELAY_CATEGORY_BADGE[pattern.category]}>
                    {DELAY_CATEGORY_LABELS[pattern.category]}
                  </CategoryBadge>
                  <span className="text-sm text-body">{TARGET_TYPE_LABELS[pattern.targetType]}</span>
                </div>
                <span className="text-sm font-semibold text-ink">
                  {pluralize(pattern.count, 'delay record')}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card padded={false}>
        <div className="p-6 pb-0">
          <CardHeader
            as="h3"
            title="Most Frequently Delayed Targets"
            description="Tasks and milestones with the highest number of recorded delays."
          />
        </div>

        {data.topTargets.length === 0 ? (
          <div className="px-6 pb-6">
            <EmptyState
              title="No Delayed Targets"
              description="No delayed tasks or milestones available."
            />
          </div>
        ) : (
          <div className="overflow-x-auto pb-2">
            <table className={cx(tableClasses.table, 'min-w-[450px]')}>
              <thead>
                <tr className={tableClasses.headRow}>
                  <th scope="col" className={cx(tableClasses.th, 'pl-6')}>Rank</th>
                  <th scope="col" className={tableClasses.th}>Target</th>
                  <th scope="col" className={tableClasses.th}>Type</th>
                  <th scope="col" className={cx(tableClasses.th, 'pr-6 text-right')}>Delay Records</th>
                </tr>
              </thead>
              <tbody>
                {data.topTargets.map((target, index) => (
                  <tr key={`${target.targetType}:${target.targetId}`} className={tableClasses.row}>
                    <td className={cx(tableClasses.td, 'pl-6 font-mono font-semibold tabular-nums text-ink')}>
                      #{index + 1}
                    </td>
                    <td className={cx(tableClasses.td, 'font-medium text-ink')}>
                      {target.targetTitle}
                      {target.targetIsDeleted && (
                        <span className="ml-2 text-xs font-normal text-muted">(deleted)</span>
                      )}
                    </td>
                    <td className={tableClasses.td}>{TARGET_TYPE_LABELS[target.targetType]}</td>
                    <td className={cx(tableClasses.td, tableClasses.numeric, 'pr-6 font-semibold text-ink')}>
                      {target.count}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </section>
  );
}
