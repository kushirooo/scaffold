'use client';

import React, { useEffect, useState } from 'react';
import {
  DelayCategory,
  DelayHistoryItem,
  DelayTargetType,
} from '@/types/delay';
import {
  fetchProjectDelayHistory,
  exportProjectDelayHistory,
} from '@/services/delayService';

interface DelayHistoryProps {
  projectId: string;
  tasks: { id: string; title: string }[];
  milestones: { id: string; name: string }[];
  refreshKey?: number;
  canExport?: boolean;
}

const CATEGORY_LABELS: Record<DelayCategory, string> = {
  RESOURCE_SHORTAGE: 'Resource Shortage',
  SCOPE_CHANGE: 'Scope Change',
  EXTERNAL_FACTOR: 'External Factor',
  TECHNICAL_ISSUE: 'Technical Issue',
  COMMUNICATION_DELAY: 'Communication Delay',
  OTHER: 'Other',
};

function formatDateTime(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleString();
}

function formatDate(value: string): string {
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);

  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleDateString();
}

export default function DelayHistory({
  projectId,
  tasks,
  milestones,
  refreshKey = 0,
  canExport = false,
}: DelayHistoryProps) {
  const [history, setHistory] = useState<DelayHistoryItem[]>([]);
  const [category, setCategory] = useState<DelayCategory | ''>('');
  const [targetType, setTargetType] = useState<DelayTargetType | ''>('');
  const [targetId, setTargetId] = useState('');
  const [loading, setLoading] = useState(true);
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

    const loadHistory = async () => {
      setLoading(true);
      setError(null);

      try {
        const records = await fetchProjectDelayHistory(projectId, {
          ...(category ? { category } : {}),
          ...(targetType ? { targetType } : {}),
          ...(targetId ? { targetId } : {}),
        });

        if (!cancelled) {
          setHistory(records);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load project delay history.',
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void loadHistory();

    return () => {
      cancelled = true;
    };
  }, [projectId, category, targetType, targetId, refreshKey]);

  const targetOptions =
    targetType === 'TASK'
      ? tasks.map((task) => ({
          id: task.id,
          title: task.title,
        }))
      : targetType === 'MILESTONE'
        ? milestones.map((milestone) => ({
            id: milestone.id,
            title: milestone.name,
          }))
        : [];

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
            className="block text-sm font-medium text-slate-700 mb-1"
          >
            Category
          </label>

          <select
            id="delay-category-filter"
            value={category}
            onChange={(e) =>
              setCategory(e.target.value as DelayCategory | '')
            }
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
          >
            <option value="">All Categories</option>
            {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="delay-target-filter"
            className="block text-sm font-medium text-slate-700 mb-1"
          >
            Target Type
          </label>

          <select
            id="delay-target-filter"
            value={targetType}
            onChange={(e) => {
              setTargetType(e.target.value as DelayTargetType | '');
              setTargetId('');
            }}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
          >
            <option value="">All Target Types</option>
            <option value="TASK">Task</option>
            <option value="MILESTONE">Milestone</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="delay-target-id-filter"
            className="block text-sm font-medium text-slate-700 mb-1"
          >
            Specific Target
          </label>

          <select
            id="delay-target-id-filter"
            value={targetId}
            onChange={(e) => setTargetId(e.target.value)}
            disabled={!targetType}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
          >
            <option value="">All Targets</option>

            {targetOptions.map((target) => (
              <option key={target.id} value={target.id}>
                {target.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Loading */}
      {loading && (
        <p className="py-8 text-center text-sm text-slate-500">
          Loading delay history...
        </p>
      )}

      {/* Error */}
      {error && !loading && (
        <div
          className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          role="alert"
        >
          {error}
        </div>
      )}

      {/* Empty state */}
      {!loading && !error && history.length === 0 && (
        <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center">
          <h3 className="font-semibold text-slate-800">
            No delay records found
          </h3>
          <p className="mt-2 text-sm text-slate-500">
            Delay records will appear here after a delay has been logged.
          </p>
        </div>
      )}

      {/* Delay records */}
      {!loading && !error && history.length > 0 && (
        <div className="space-y-4">
          <p className="text-xs font-mono text-slate-500">
            {history.length} delay record(s)
          </p>

          {history.map((record) => (
            <article
              key={record.id}
              className="rounded-xl border border-slate-200 p-4"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h3 className="font-semibold text-slate-900">
                    {record.targetTitle}
                  </h3>

                  <p className="mt-1 text-xs font-mono text-slate-500">
                    {record.targetType === 'TASK' ? 'Task' : 'Milestone'}
                  </p>
                </div>

                <span className="inline-flex w-fit rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-800">
                  {CATEGORY_LABELS[record.category]}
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
                  <p className="text-xs text-slate-500">Target date when logged</p>
                  <p className="mt-1 text-sm font-medium text-slate-800">
                    {formatDate(record.targetDateAtLog)}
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
                Logged on: {formatDateTime(record.createdAt)}
              </p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}