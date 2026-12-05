
'use client';

import { useEffect, useMemo, useState } from 'react';
import type {
  DelayCategory,
  DelayHistoryItem,
} from '@/types/delay';
import { fetchProjectDelayHistory } from '@/services/delayService';

interface DelayAnalyticsProps {
  projectId: string;
  refreshKey?: number;
}

const CATEGORY_LABELS: Record<DelayCategory, string> = {
  RESOURCE_SHORTAGE: 'Resource Shortage',
  SCOPE_CHANGE: 'Scope Change',
  EXTERNAL_FACTOR: 'External Factor',
  TECHNICAL_ISSUE: 'Technical Issue',
  COMMUNICATION_DELAY: 'Communication Delay',
  OTHER: 'Other',
};

const CATEGORY_ORDER: DelayCategory[] = [
  'RESOURCE_SHORTAGE',
  'SCOPE_CHANGE',
  'EXTERNAL_FACTOR',
  'TECHNICAL_ISSUE',
  'COMMUNICATION_DELAY',
  'OTHER',
];

export default function DelayAnalytics({
  projectId,
  refreshKey = 0,
}: DelayAnalyticsProps) {
  const [records, setRecords] = useState<DelayHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Fetch actual delay records from the existing API.
  useEffect(() => {
    if (!projectId) {
      setRecords([]);
      setLoading(false);
      return;
    }

    let cancelled = false;

    const loadAnalytics = async () => {
      setLoading(true);
      setError(null);

      try {
        const data = await fetchProjectDelayHistory(projectId);

        if (!cancelled) {
          setRecords(data);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load delay analytics.',
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void loadAnalytics();

    return () => {
      cancelled = true;
    };
  }, [projectId, refreshKey]);

  // Calculate analytics from actual records.
 
const analytics = useMemo(() => {
  const totalDelays = records.length;

  const taskDelays = records.filter(
    (record) => record.targetType === 'TASK',
  ).length;

  const milestoneDelays = records.filter(
    (record) => record.targetType === 'MILESTONE',
  ).length;

  const categoryCounts = CATEGORY_ORDER.map((category) => ({
    category,
    label: CATEGORY_LABELS[category],
    count: records.filter(
      (record) => record.category === category,
    ).length,
  }));

  // Prepare the latest six calendar months.
  const now = new Date();

  const months = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(
      now.getFullYear(),
      now.getMonth() - (5 - index),
      1,
    );

    const key = `${date.getFullYear()}-${String(
      date.getMonth() + 1,
    ).padStart(2, '0')}`;

    return {
      key,
      label: date.toLocaleDateString(undefined, {
        month: 'short',
        year: '2-digit',
      }),
      count: 0,
    };
  });

  const monthCounts = new Map(
    months.map((month) => [month.key, 0]),
  );

  // Count actual delay records by the month they were logged.
  records.forEach((record) => {
    const date = new Date(record.createdAt);

    if (Number.isNaN(date.getTime())) return;

    const key = `${date.getFullYear()}-${String(
      date.getMonth() + 1,
    ).padStart(2, '0')}`;

    if (monthCounts.has(key)) {
      monthCounts.set(key, (monthCounts.get(key) ?? 0) + 1);
    }
  });

  const monthlyTrends = months.map((month) => ({
    ...month,
    count: monthCounts.get(month.key) ?? 0,
  }));

// Group delay records by target.
const targetCounts = new Map<
  string,
  {
    targetId: string;
    targetTitle: string;
    targetType: DelayHistoryItem['targetType'];
    count: number;
  }
>();

records.forEach((record) => {
  const key = `${record.targetType}:${record.targetId}`;

  const existing = targetCounts.get(key);

  if (existing) {
    existing.count += 1;
  } else {
    targetCounts.set(key, {
      targetId: record.targetId,
      targetTitle: record.targetTitle,
      targetType: record.targetType,
      count: 1,
    });
  }
});

// Sort by highest delay count and show the top five.
const frequentlyDelayedTargets = Array.from(
  targetCounts.values(),
)
  .sort((a, b) => b.count - a.count)
  .slice(0, 5);

 return {
  totalDelays,
  taskDelays,
  milestoneDelays,
  categoryCounts,
  monthlyTrends,
  frequentlyDelayedTargets,
};

}, [records]);

// Find the highest category count.
const categoryMax = Math.max(
  1,
  ...analytics.categoryCounts.map((item) => item.count),
);

// Find the highest monthly delay count.
const trendMax = Math.max(
  1,
  ...analytics.monthlyTrends.map((item) => item.count),
);

// Calculate the position of each monthly data point.
const trendCoordinates = analytics.monthlyTrends.map(
  (month, index) => ({
    x: 60 + index * 96,
    y: 190 - (month.count / trendMax) * 150,
  }),
);

// Connect the data points to create the trend line.
const trendPolyline = trendCoordinates
  .map((point) => `${point.x},${point.y}`)
  .join(' ');

  const taskPercentage =
  analytics.totalDelays > 0
    ? (analytics.taskDelays / analytics.totalDelays) * 100
    : 0;

const milestonePercentage =
  analytics.totalDelays > 0
    ? (analytics.milestoneDelays / analytics.totalDelays) * 100
    : 0;

const radius = 42;
const circumference = 2 * Math.PI * radius;

const taskArc = (taskPercentage / 100) * circumference;
const milestoneArc = (milestonePercentage / 100) * circumference;

  
  if (loading) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <p className="text-sm text-slate-500">
          Loading delay analytics...
        </p>
      </section>
    );
  }

  if (error) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-xl font-semibold text-slate-900">
          Delay Analytics
        </h2>

        <p className="mt-3 text-sm text-red-600" role="alert">
          {error}
        </p>
      </section>
    );
  }

  return (
    <section className="space-y-6">
      {/* Section Heading */}
      <div>
        <h2 className="text-xl font-semibold text-slate-900">
          Delay Analytics
        </h2>

        <p className="mt-1 text-sm text-slate-500">
          Overview of project delay patterns and contributing causes.
        </p>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">

        {/* Total Delays */}
        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-slate-500">
            Total Delays
          </p>

          <p className="mt-3 text-3xl font-semibold text-[#142D4E]">
            {analytics.totalDelays}
          </p>

          <p className="mt-2 text-xs text-slate-400">
            Recorded delay entries
          </p>
        </article>

        {/* Task Delays */}
        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-slate-500">
            Task Delays
          </p>

          <p className="mt-3 text-3xl font-semibold text-[#142D4E]">
            {analytics.taskDelays}
          </p>

          <p className="mt-2 text-xs text-slate-400">
            Delays associated with tasks
          </p>
        </article>

        {/* Milestone Delays */}
        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-slate-500">
            Milestone Delays
          </p>

          <p className="mt-3 text-3xl font-semibold text-[#142D4E]">
            {analytics.milestoneDelays}
          </p>

          <p className="mt-2 text-xs text-slate-400">
            Delays associated with milestones
          </p>
        </article>

        {/* Most Common Category */}
        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-slate-500">
            Most Common Category
          </p>

          <p className="mt-3 text-lg font-semibold text-[#142D4E]">
            {analytics.totalDelays > 0
              ? analytics.categoryCounts.reduce((highest, current) =>
                  current.count > highest.count ? current : highest,
                ).label
              : 'No data'}
          </p>

          <p className="mt-2 text-xs text-slate-400">
            Based on recorded delay entries
          </p>
        </article>
      </div>

    
{/* Delay Trends */}
<div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
  <div className="mb-6">
    <h3 className="text-lg font-semibold text-slate-900">
      Delay Trends
    </h3>

    <p className="mt-1 text-sm text-slate-500">
      Monthly delay records over the last six calendar months.
    </p>
  </div>

  <div className="w-full overflow-x-auto">
    <svg
      viewBox="0 0 600 245"
      className="w-full min-w-[500px]"
      role="img"
      aria-label="Monthly delay trend over the last six months"
    >
      {[0, 1, 2, 3, 4].map((step) => {
        const y = 40 + step * 37.5;
        const value = Math.round(trendMax * (4 - step) / 4);

        return (
          <g key={step}>
            <line
              x1="60"
              y1={y}
              x2="540"
              y2={y}
              stroke="#E2E8F0"
              strokeDasharray="4 4"
            />

            <text
              x="45"
              y={y + 4}
              textAnchor="end"
              fontSize="11"
              fill="#64748B"
            >
              {value}
            </text>
          </g>
        );
      })}

      <polyline
        points={trendPolyline}
        fill="none"
        stroke="#142D4E"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {trendCoordinates.map((point, index) => (
        <circle
          key={analytics.monthlyTrends[index].key}
          cx={point.x}
          cy={point.y}
          r="5"
          fill="#142D4E"
          stroke="white"
          strokeWidth="2"
        />
      ))}

      {analytics.monthlyTrends.map((month, index) => (
        <text
          key={month.key}
          x={60 + index * 96}
          y="220"
          textAnchor="middle"
          fontSize="11"
          fill="#64748B"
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

    <span className="text-sm font-semibold text-[#142D4E]">
      {analytics.monthlyTrends.reduce(
        (total, month) => total + month.count,
        0,
      )}
    </span>
  </div>
</div>


{/* Target Type Breakdown */}
<div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
  <h3 className="text-lg font-semibold text-slate-900">
    Target Type Breakdown
  </h3>

  <p className="mt-1 text-sm text-slate-500">
    Comparison of delays recorded against tasks and milestones.
  </p>

  <div className="mt-6 flex flex-col items-center gap-8 sm:flex-row sm:justify-center">

    {/* Doughnut Chart */}
    <div className="relative h-48 w-48 shrink-0">
      <svg
        viewBox="0 0 120 120"
        className="h-full w-full"
        role="img"
        aria-label={`Task delays: ${analytics.taskDelays}, milestone delays: ${analytics.milestoneDelays}`}
      >
        <circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          stroke="#E2E8F0"
          strokeWidth="16"
        />

        {analytics.totalDelays > 0 && (
          <>
            <circle
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              stroke="#142D4E"
              strokeWidth="16"
              strokeDasharray={`${taskArc} ${circumference}`}
              transform="rotate(-90 60 60)"
            />

            <circle
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              stroke="#8DA9C4"
              strokeWidth="16"
              strokeDasharray={`${milestoneArc} ${circumference}`}
              strokeDashoffset={-taskArc}
              transform="rotate(-90 60 60)"
            />
          </>
        )}
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-3xl font-semibold text-[#142D4E]">
          {analytics.totalDelays}
        </span>

        <span className="text-xs text-slate-500">
          Total Delays
        </span>
      </div>
    </div>

    {/* Chart Legend */}
    <div className="w-full max-w-xs space-y-5">

      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="h-3 w-3 rounded-full bg-[#142D4E]" />
          <span className="text-sm text-slate-700">
            Task Delays
          </span>
        </div>

        <div className="text-right">
          <p className="font-semibold text-slate-900">
            {analytics.taskDelays}
          </p>
          <p className="text-xs text-slate-500">
            {taskPercentage.toFixed(1)}%
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="h-3 w-3 rounded-full bg-[#8DA9C4]" />
          <span className="text-sm text-slate-700">
            Milestone Delays
          </span>
        </div>

        <div className="text-right">
          <p className="font-semibold text-slate-900">
            {analytics.milestoneDelays}
          </p>
          <p className="text-xs text-slate-500">
            {milestonePercentage.toFixed(1)}%
          </p>
        </div>
      </div>

    </div>
  </div>
</div>


      {/* Category Breakdown */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-6">
          <h3 className="text-lg font-semibold text-slate-900">
            Delay Categories
          </h3>

          <p className="mt-1 text-sm text-slate-500">
            Distribution of delays across the six recorded categories.
          </p>
        </div>

        <div className="space-y-5">
          {analytics.categoryCounts.map((item) => (
            <div key={item.category}>
              <div className="mb-2 flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-slate-700">
                  {item.label}
                </span>

                <span className="text-sm font-semibold text-[#142D4E]">
                  {item.count}
                </span>
              </div>

              <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-[#142D4E] transition-all"
                  style={{
                    width: `${(item.count / categoryMax) * 100}%`,
                  }}
                />
              </div>
            </div>
          ))}
        </div>

        {analytics.totalDelays === 0 && (
          <p className="mt-5 text-center text-sm text-slate-400">
            No delay records available for analysis.
          </p>
        )}
      </div>


{/* Most Frequently Delayed Targets */}
<div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
  <div className="mb-6">
    <h3 className="text-lg font-semibold text-slate-900">
      Most Frequently Delayed Targets
    </h3>

    <p className="mt-1 text-sm text-slate-500">
      Tasks and milestones with the highest number of recorded delays.
    </p>
  </div>

  {analytics.frequentlyDelayedTargets.length === 0 ? (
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
            <th className="px-4 py-3 text-right">
              Delay Records
            </th>
          </tr>
        </thead>

        <tbody>
          {analytics.frequentlyDelayedTargets.map(
            (target, index) => (
              <tr
                key={`${target.targetType}:${target.targetId}`}
                className="border-b border-slate-100 last:border-0"
              >
                <td className="px-4 py-4 text-sm font-semibold text-[#142D4E]">
                  #{index + 1}
                </td>

                <td className="px-4 py-4 text-sm font-medium text-slate-800">
                  {target.targetTitle}
                </td>

                <td className="px-4 py-4 text-sm text-slate-600">
                  {target.targetType === 'TASK'
                    ? 'Task'
                    : 'Milestone'}
                </td>

                <td className="px-4 py-4 text-right">
                  <span className="inline-flex rounded-lg bg-slate-100 px-3 py-1 text-sm font-semibold text-[#142D4E]">
                    {target.count}
                  </span>
                </td>
              </tr>
            ),
          )}
        </tbody>
      </table>
    </div>
  )}
</div>


    </section>
  );
}
