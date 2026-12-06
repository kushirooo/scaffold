'use client';

import { useEffect, useMemo, useState } from 'react';

import type {
  DelayCategory,
  DelayHistoryItem,
  DelayTargetType,
} from '@/types/delay';
import {
  fetchProjectDelayHistory,
  exportProjectDelayHistory,
} from '@/services/delayService';

import {
  DELAY_CATEGORY_BADGE,
  DELAY_CATEGORY_LABELS,
  DELAY_CATEGORY_ORDER,
  formatDelayDate,
  formatDelayDateTime,
  pluralize,
} from '@/lib/delays';

import {
  fetchProjectDelayHistory,
  exportProjectDelayHistory,
} from '@/services/delayService';
    
interface DelayHistoryProps {
  projectId: string;
  isProjectOwnerPM?: boolean;
  refreshKey?: number;
  canExport?: boolean;
}

const PAGE_SIZE = 10;

export default function DelayHistory({
  projectId,
  isProjectOwnerPM = false,
  refreshKey = 0,
  canExport = false,
}: DelayHistoryProps) {
  const [records, setRecords] = useState<DelayHistoryItem[]>([]);
  const [category, setCategory] = useState<DelayCategory | ''>('');
  const [targetType, setTargetType] = useState<DelayTargetType | ''>('');
  const [targetId, setTargetId] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const requestKey = `${projectId}:${refreshKey}`;
  const [settledKey, setSettledKey] = useState<string | null>(null);
  const loading = settledKey !== requestKey;
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
const [exportError, setExportError] = useState<string | null>(null);

const handleExport = async () => {
  if (!canExport || exporting) return;

  setExporting(true);
  setExportError(null);

  try {
    const blob = await exportProjectDelayHistory(projectId, {
      ...(category ? { category } : {}),
      ...(targetType ? { targetType } : {}),
      ...(targetId ? { targetId } : {}),
    });

    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');

    link.href = url;
    link.download = `project-${projectId}-delay-causes.csv`;

    document.body.appendChild(link);
    link.click();
    link.remove();

    window.setTimeout(() => {
      window.URL.revokeObjectURL(url);
    }, 1000);
  } catch (err) {
    setExportError(
      err instanceof Error
        ? err.message
        : 'Unable to export delay history.',
    );
  } finally {
    setExporting(false);
  }
};

  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;

    fetchProjectDelayHistory(projectId)
      .then((list) => {
        if (!cancelled) {
          setRecords(list);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load project delay history.',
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

  const targetOptions = useMemo(() => {
    if (!targetType) return [];
    const seen = new Map<string, string>();
    for (const record of records) {
      if (record.targetType !== targetType || seen.has(record.targetId))
        continue;
      seen.set(
        record.targetId,
        record.targetIsDeleted
          ? `${record.targetTitle} (deleted)`
          : record.targetTitle,
      );
    }
    return Array.from(seen, ([id, label]) => ({ id, label }));
  }, [records, targetType]);

  const filtered = useMemo(
    () =>
      records.filter(
        (r) =>
          (!category || r.category === category) &&
          (!targetType || r.targetType === targetType) &&
          (!targetId || r.targetId === targetId),
      ),
    [records, category, targetType, targetId],
  );

  const visible = filtered.slice(0, visibleCount);

  const handleExport = async () => {
    setExporting(true);
    setExportError(null);
    try {
      await downloadProjectDelaysCsv(projectId, {
        ...(category ? { category } : {}),
        ...(targetType ? { targetType } : {}),
        ...(targetId ? { targetId } : {}),
      });
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Unable to export delay records.',
      );
    } finally {
      setExporting(false);
    }
  };

  const selectClass =
    'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-400';

  return (
<section className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
  <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
    <div>
      <h2 className="text-xl font-semibold text-slate-900">
        Project Delay History
      </h2>
      <p className="mt-1 text-sm text-slate-500">
        View all delay records logged for this project.
      </p>
    </div>

    {canExport && (
      <button
        type="button"
        onClick={() => void handleExport()}
        disabled={loading || exporting}
        className="rounded-lg bg-[#142D4E] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#1D416B] disabled:cursor-not-allowed disabled:opacity-50"
      >
        {exporting ? 'Exporting...' : 'Download CSV'}
      </button>
    )}
  </div>

  {exportError && (
    <p className="mb-4 text-sm text-red-600" role="alert">
      {exportError}
    </p>
  )}

  {/* Filters */}
  <div className="grid grid-cols-1 gap-4 mb-6 md:grid-cols-3">
        <div>
          <label
            htmlFor="delay-category-filter"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            Category
          </label>
          <select
            id="delay-category-filter"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value as DelayCategory | '');
              setVisibleCount(PAGE_SIZE);
            }}
            className={selectClass}
          >
            <option value="">All Categories</option>
            {DELAY_CATEGORY_ORDER.map((value) => (
              <option key={value} value={value}>
                {DELAY_CATEGORY_LABELS[value]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="delay-target-filter"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            Target Type
          </label>
          <select
            id="delay-target-filter"
            value={targetType}
            onChange={(e) => {
              setTargetType(e.target.value as DelayTargetType | '');
              setTargetId('');
              setVisibleCount(PAGE_SIZE);
            }}
            className={selectClass}
          >
            <option value="">All Target Types</option>
            <option value="TASK">Task</option>
            <option value="MILESTONE">Milestone</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="delay-target-id-filter"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            Specific Target
          </label>
          <select
            id="delay-target-id-filter"
            value={targetId}
            onChange={(e) => {
              setTargetId(e.target.value);
              setVisibleCount(PAGE_SIZE);
            }}
            disabled={!targetType}
            className={selectClass}
          >
            <option value="">All Targets</option>
            {targetOptions.map((target) => (
              <option key={target.id} value={target.id}>
                {target.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading && (
        <p className="py-8 text-center text-sm text-slate-500">
          Loading delay history...
        </p>
      )}

      {error && !loading && (
        <div
          className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          role="alert"
        >
          {error}
        </div>
      )}

      {!loading && !error && filtered.length === 0 && (
        <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center">
          {records.length > 0 ? (
            <p className="text-sm text-slate-500">
              No delay records match these filters.
            </p>
          ) : (
            <>
              <h3 className="font-semibold text-slate-800">
                No delay records found
              </h3>
              <p className="mt-2 text-sm text-slate-500">
                Delay records will appear here after a delay has been logged.
              </p>
            </>
          )}
        </div>
      )}

      {!loading && !error && filtered.length > 0 && (
        <div className="space-y-4">
          <p className="text-xs font-mono text-slate-500" aria-live="polite">
            {pluralize(filtered.length, 'delay record')}
          </p>

          {visible.map((record) => (
            <article
              key={record.id}
              className="rounded-xl border border-slate-200 p-4"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h3 className="font-semibold text-slate-900">
                    {record.targetTitle}
                    {record.targetIsDeleted && (
                      <span className="ml-2 text-xs font-normal text-slate-500">
                        (deleted)
                      </span>
                    )}
                  </h3>
                  <p className="mt-1 text-xs font-mono text-slate-500">
                    {record.targetType === 'TASK' ? 'Task' : 'Milestone'}
                  </p>
                </div>

                <span
                  className={`inline-flex w-fit rounded-full px-3 py-1 text-xs font-medium ${DELAY_CATEGORY_BADGE[record.category]}`}
                >
                  {DELAY_CATEGORY_LABELS[record.category]}
                </span>
              </div>

              <div className="mt-4">
                <p className="text-xs font-semibold uppercase text-slate-500">
                  Explanation
                </p>
                <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">
                  {record.explanation || 'No explanation provided.'}
                </p>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2">
                <div>
                  <p className="text-xs text-slate-500">
                    Target date when logged
                  </p>
                  <p className="mt-1 text-sm font-medium text-slate-800">
                    {formatDelayDate(record.targetDateAtLog)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Logged by</p>
                  <p className="mt-1 text-sm font-medium text-slate-800">
                    {record.loggedByName}
                  </p>
                </div>
              </div>

              <p className="mt-3 text-xs font-mono text-slate-400">
                Logged on: {formatDelayDateTime(record.createdAt)}
              </p>
            </article>
          ))}

          {visibleCount < filtered.length && (
            <div className="text-center">
              <button
                type="button"
                onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-navy)]"
              >
                Show more
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
