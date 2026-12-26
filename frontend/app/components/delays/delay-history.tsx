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
import { Download } from 'lucide-react';
import {
  Button,
  Card,
  CardHeader,
  CategoryBadge,
  EmptyState,
  Label,
  Message,
  Select,
  SkeletonRows,
} from '@/components/ui';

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

  return (
    <Card>
      <CardHeader
        title="Delay History"
        description="View all delay records logged for this project."
        actions={
          canExport ? (
            <Button
              variant="secondary"
              onClick={() => void handleExport()}
              disabled={loading}
              loading={exporting}
              icon={<Download aria-hidden="true" />}
            >
              {exporting ? 'Exporting…' : 'Download CSV'}
            </Button>
          ) : undefined
        }
      />

      {exportError && (
        <Message tone="error" className="mb-4">
          {exportError}
        </Message>
      )}

      {/* Filters */}
      <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-3">
        <div>
          <Label htmlFor="delay-category-filter" className="mb-2">
            Category
          </Label>
          <Select
            id="delay-category-filter"
            fieldSize="compact"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value as DelayCategory | '');
              setVisibleCount(PAGE_SIZE);
            }}
          >
            <option value="">All Categories</option>
            {DELAY_CATEGORY_ORDER.map((value) => (
              <option key={value} value={value}>
                {DELAY_CATEGORY_LABELS[value]}
              </option>
            ))}
          </Select>
        </div>

        <div>
          <Label htmlFor="delay-target-filter" className="mb-2">
            Target Type
          </Label>
          <Select
            id="delay-target-filter"
            fieldSize="compact"
            value={targetType}
            onChange={(e) => {
              setTargetType(e.target.value as DelayTargetType | '');
              setTargetId('');
              setVisibleCount(PAGE_SIZE);
            }}
          >
            <option value="">All Target Types</option>
            <option value="TASK">Task</option>
            <option value="MILESTONE">Milestone</option>
          </Select>
        </div>

        <div>
          <Label htmlFor="delay-target-id-filter" className="mb-2">
            Specific Target
          </Label>
          <Select
            id="delay-target-id-filter"
            fieldSize="compact"
            value={targetId}
            onChange={(e) => {
              setTargetId(e.target.value);
              setVisibleCount(PAGE_SIZE);
            }}
            disabled={!targetType}
          >
            <option value="">All Targets</option>
            {targetOptions.map((target) => (
              <option key={target.id} value={target.id}>
                {target.label}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {loading && <SkeletonRows label="Loading delay history…" rows={3} />}

      {error && !loading && <Message tone="error">{error}</Message>}

      {!loading && !error && filtered.length === 0 && (
        records.length > 0 ? (
          <EmptyState
            title="No Matching Records"
            description="No delay records match these filters."
          />
        ) : (
          <EmptyState
            title="No Delay Records Yet"
            description="Delay records will appear here after a delay has been logged."
          />
        )
      )}

      {!loading && !error && filtered.length > 0 && (
        <div className="space-y-4">
          <p className="font-mono text-xs text-muted" aria-live="polite">
            {pluralize(filtered.length, 'delay record')}
          </p>

          {visible.map((record) => (
            <article key={record.id} className="rounded-card border border-outline p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h3 className="text-base font-semibold text-ink">
                    {record.targetTitle}
                    {record.targetIsDeleted && (
                      <span className="ml-2 text-xs font-normal text-muted">(deleted)</span>
                    )}
                  </h3>
                  <p className="mt-1 text-xs text-muted">
                    {record.targetType === 'TASK' ? 'Task' : 'Milestone'}
                  </p>
                </div>

                <CategoryBadge classes={DELAY_CATEGORY_BADGE[record.category]} className="w-fit">
                  {DELAY_CATEGORY_LABELS[record.category]}
                </CategoryBadge>
              </div>

              <div className="mt-4">
                <p className="text-xs font-medium uppercase tracking-caps text-muted">Explanation</p>
                <p className="mt-1 whitespace-pre-wrap text-sm text-body">
                  {record.explanation || 'No explanation provided.'}
                </p>
              </div>

              <dl className="mt-4 grid grid-cols-1 gap-3 border-t border-divider pt-3 sm:grid-cols-3">
                <div>
                  <dt className="text-xs text-muted">Target Date When Logged</dt>
                  <dd className="mt-1 font-mono text-sm font-medium tabular-nums text-ink">
                    {formatDelayDate(record.targetDateAtLog)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Logged By</dt>
                  <dd className="mt-1 text-sm font-medium text-ink">{record.loggedByName}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Logged On</dt>
                  <dd className="mt-1 font-mono text-sm tabular-nums text-ink">
                    {formatDelayDateTime(record.createdAt)}
                  </dd>
                </div>
              </dl>
            </article>
          ))}

          {visibleCount < filtered.length && (
            <div className="text-center">
              <Button
                variant="secondary"
                onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}
              >
                Show More
              </Button>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
