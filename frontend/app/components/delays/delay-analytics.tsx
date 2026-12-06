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

interface DelayAnalyticsProps {
  projectId: string;
  refreshKey?: number;
}

const TARGET_TYPE_LABELS = { TASK: 'Task', MILESTONE: 'Milestone' } as const;

const card = 'rounded-2xl border border-slate-200 bg-white p-6 shadow-sm';
const statCard = 'rounded-2xl border border-slate-200 bg-white p-5 shadow-sm';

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
      <section className={card}>
        <p className="text-sm text-slate-500">Loading delay analytics...</p>
      </section>
    );
  }

  if (error || !data || !view) {
    return (
      <section className={card}>
        <h2 className="text-xl font-semibold text-slate-900">
          Delay Analytics
        </h2>
        <p className="mt-3 text-sm text-red-600" role="alert">
          {error ?? 'Unable to load delay analytics.'}
        </p>
      </section>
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
        <h2 className="text-xl font-semibold text-slate-900">
          Delay Analytics
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Overview of project delay patterns and contributing causes.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <article className={statCard}>
          <p className="text-sm font-medium text-slate-500">Total Delays</p>
          <p className="mt-3 text-3xl font-semibold text-[var(--color-brand-navy)]">
            {view.total}
          </p>
          <p className="mt-2 text-xs text-slate-400">Recorded delay entries</p>
        </article>
        <article className={statCard}>
          <p className="text-sm font-medium text-slate-500">Task Delays</p>
          <p className="mt-3 text-3xl font-semibold text-[var(--color-brand-navy)]">
            {view.taskDelays}
          </p>
          <p className="mt-2 text-xs text-slate-400">
            Delays associated with tasks
          </p>
        </article>
        <article className={statCard}>
          <p className="text-sm font-medium text-slate-500">Milestone Delays</p>
          <p className="mt-3 text-3xl font-semibold text-[var(--color-brand-navy)]">
            {view.milestoneDelays}
          </p>
          <p className="mt-2 text-xs text-slate-400">
            Delays associated with milestones
          </p>
        </article>
        <article className={statCard}>
          <p className="text-sm font-medium text-slate-500">
            Most Common Category
          </p>
          <p className="mt-3 text-lg font-semibold text-[var(--color-brand-navy)]">
            {view.topCategory ? view.topCategory.label : 'No data'}
          </p>
          <p className="mt-2 text-xs text-slate-400">
            Based on recorded delay entries
          </p>
        </article>
      </div>

      <div className={card}>
        <div className="mb-6">
          <h3 className="text-lg font-semibold text-slate-900">Delay Trends</h3>
          <p className="mt-1 text-sm text-slate-500">
            Monthly delay records over the last six calendar months.
          </p>
        </div>

        <div className="w-full overflow-x-auto">
          <svg
            viewBox="0 0 600 245"
            className="w-full min-w-[500px]"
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
                  <text
                    x="45"
                    y={y + 4}
                    textAnchor="end"
                    fontSize="11"
                    fill="var(--color-text-muted)"
                  >
                    {tick}
                  </text>
                </g>
              );
            })}

            <polyline
              points={view.polyline}
              fill="none"
              stroke="var(--color-brand-navy)"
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
                fill="var(--color-brand-navy)"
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
                fill="var(--color-text-muted)"
              >
                {month.label}
              </text>
            ))}
          </svg>
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4">
          <span className="text-xs text-slate-500">
            Total records in displayed period
          </span>
          <span className="text-sm font-semibold text-[var(--color-brand-navy)]">
            {view.months.reduce((sum, m) => sum + m.count, 0)}
          </span>
        </div>
      </div>

      <div className={card}>
        <h3 className="text-lg font-semibold text-slate-900">
          Target Type Breakdown
        </h3>
        <p className="mt-1 text-sm text-slate-500">
          Comparison of delays recorded against tasks and milestones.
        </p>

        <div className="mt-6 flex flex-col items-center gap-8 sm:flex-row sm:justify-center">
          <div className="relative h-48 w-48 shrink-0">
            <svg
              viewBox="0 0 120 120"
              className="h-full w-full"
              role="img"
              aria-label={typeLabel}
            >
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
                    stroke="var(--color-brand-navy)"
                    strokeWidth="16"
                    strokeDasharray={`${taskArc} ${circumference}`}
                    transform="rotate(-90 60 60)"
                  />
                  <circle
                    cx="60"
                    cy="60"
                    r={radius}
                    fill="none"
                    stroke="var(--color-chart-progress)"
                    strokeWidth="16"
                    strokeDasharray={`${milestoneArc} ${circumference}`}
                    strokeDashoffset={-taskArc}
                    transform="rotate(-90 60 60)"
                  />
                </>
              )}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-3xl font-semibold text-[var(--color-brand-navy)]">
                {view.total}
              </span>
              <span className="text-xs text-slate-500">Total Delays</span>
            </div>
          </div>

          <div className="w-full max-w-xs space-y-5">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="h-3 w-3 rounded-full bg-[var(--color-brand-navy)]" />
                <span className="text-sm text-slate-700">Task Delays</span>
              </div>
              <div className="text-right">
                <p className="font-semibold text-slate-900">
                  {view.taskDelays}
                </p>
                <p className="text-xs text-slate-500">{taskPct.toFixed(1)}%</p>
              </div>
            </div>
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="h-3 w-3 rounded-full bg-[var(--color-chart-progress)]" />
                <span className="text-sm text-slate-700">Milestone Delays</span>
              </div>
              <div className="text-right">
                <p className="font-semibold text-slate-900">
                  {view.milestoneDelays}
                </p>
                <p className="text-xs text-slate-500">
                  {milestonePct.toFixed(1)}%
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className={card}>
        <div className="mb-6">
          <h3 className="text-lg font-semibold text-slate-900">
            Delay Categories
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            Distribution of delays across the six recorded categories.
          </p>
        </div>

        <div className="space-y-5">
          {view.categories.map((item) => (
            <div key={item.category}>
              <div className="mb-2 flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-slate-700">
                  {item.label}
                </span>
                <span className="text-sm font-semibold text-[var(--color-brand-navy)]">
                  {item.count}
                </span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-[var(--color-brand-navy)] transition-all"
                  style={{ width: `${(item.count / view.categoryMax) * 100}%` }}
                />
              </div>
            </div>
          ))}
        </div>

        {view.total === 0 && (
          <p className="mt-5 text-center text-sm text-slate-400">
            No delay records available for analysis.
          </p>
        )}
      </div>

      <div className={card}>
        <div className="mb-6">
          <h3 className="text-lg font-semibold text-slate-900">
            Recurring Patterns
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            Category and target type combinations that keep coming back.
          </p>
        </div>

        {data.recurringPatterns.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
            No recurring patterns yet.
          </p>
        ) : (
          <ul className="space-y-3">
            {data.recurringPatterns.map((pattern) => (
              <li
                key={`${pattern.category}:${pattern.targetType}`}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 px-4 py-3"
              >
                <div className="flex flex-wrap items-center gap-3">
                  <span
                    className={`inline-flex rounded-full px-3 py-1 text-xs font-medium ${DELAY_CATEGORY_BADGE[pattern.category]}`}
                  >
                    {DELAY_CATEGORY_LABELS[pattern.category]}
                  </span>
                  <span className="text-sm text-slate-600">
                    {TARGET_TYPE_LABELS[pattern.targetType]}
                  </span>
                </div>
                <span className="text-sm font-semibold text-[var(--color-brand-navy)]">
                  {pluralize(pattern.count, 'delay record')}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className={card}>
        <div className="mb-6">
          <h3 className="text-lg font-semibold text-slate-900">
            Most Frequently Delayed Targets
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            Tasks and milestones with the highest number of recorded delays.
          </p>
        </div>

        {data.topTargets.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center">
            <p className="text-sm text-slate-500">
              No delayed tasks or milestones available.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[450px] text-left">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="px-4 py-3">Rank</th>
                  <th className="px-4 py-3">Target</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3 text-right">Delay Records</th>
                </tr>
              </thead>
              <tbody>
                {data.topTargets.map((target, index) => (
                  <tr
                    key={`${target.targetType}:${target.targetId}`}
                    className="border-b border-slate-100 last:border-0"
                  >
                    <td className="px-4 py-4 text-sm font-semibold text-[var(--color-brand-navy)]">
                      #{index + 1}
                    </td>
                    <td className="px-4 py-4 text-sm font-medium text-slate-800">
                      {target.targetTitle}
                      {target.targetIsDeleted && (
                        <span className="ml-2 text-xs font-normal text-slate-500">
                          (deleted)
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-4 text-sm text-slate-600">
                      {TARGET_TYPE_LABELS[target.targetType]}
                    </td>
                    <td className="px-4 py-4 text-right">
                      <span className="inline-flex rounded-lg bg-slate-100 px-3 py-1 text-sm font-semibold text-[var(--color-brand-navy)]">
                        {target.count}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
