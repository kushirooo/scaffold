import { Check, Pin } from 'lucide-react';
import { Badge } from '@/components/ui';
import { formatDate, formatDateTime } from '@/lib/format';
import { HEALTH_TONE, TONE_DOT } from '@/lib/tones';
import type { HealthStatus } from '@/types/milestone';
import {
  PUBLIC_STATUS_LABELS,
  UPDATE_KIND_LABELS,
  type ProgressDetails,
  type PublicMilestoneStatus,
  type PublicProgressUpdate,
} from '@/types/stakeholder-updates';

const HEALTH: Record<PublicMilestoneStatus, HealthStatus> = {
  ON_TRACK: 'GREEN',
  AT_RISK: 'YELLOW',
  OVERDUE: 'RED',
  COMPLETED: 'GREEN',
};

export function StatusBadge({ status }: { status: PublicMilestoneStatus }) {
  const completed = status === 'COMPLETED';
  return (
    <Badge tone={HEALTH_TONE[HEALTH[status]]} dot={!completed}>
      {completed && <Check className="size-3.5" aria-hidden="true" />}
      {PUBLIC_STATUS_LABELS[status]}
    </Badge>
  );
}

export function MilestoneDetails({ name, details }: { name: string; details: ProgressDetails }) {
  const { status, completionPercent, targetDate, nextAction, responsibleName } = details;
  return (
    <div className="min-w-0 wrap-anywhere">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="font-semibold text-ink">{name}</h4>
        <StatusBadge status={status} />
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-5 gap-y-3 text-sm lg:grid-cols-[1fr_1fr_2fr_1.25fr]">
        <div>
          <dt className="text-xs text-muted">Completion</dt>
          <dd className="mt-1 flex items-center gap-2 font-mono tabular-nums">
            <span className="h-1.5 w-full max-w-28 overflow-hidden rounded-full bg-divider" aria-hidden="true">
              <span
                className={`block h-full rounded-full ${TONE_DOT[HEALTH_TONE[HEALTH[status]]]}`}
                style={{ width: `${completionPercent}%` }}
              />
            </span>
            <span className="shrink-0 whitespace-nowrap">{completionPercent}%</span>
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Target date</dt>
          <dd className="mt-1"><time dateTime={targetDate}>{formatDate(targetDate)}</time></dd>
        </div>
        <div className="col-span-2 lg:col-span-1">
          <dt className="text-xs text-muted">Next action</dt>
          <dd className="mt-1 whitespace-pre-line">{nextAction}</dd>
        </div>
        <div className="col-span-2 lg:col-span-1">
          <dt className="text-xs text-muted">Responsible person</dt>
          <dd className="mt-1">{responsibleName}</dd>
        </div>
      </dl>
    </div>
  );
}

/** Historical values belong to this snapshot, even if the current milestone has changed. */
export function UpdateSnapshot({ update, showPin = true }: { update: PublicProgressUpdate; showPin?: boolean }) {
  return (
    <div className="@container min-w-0 wrap-anywhere text-sm text-body">
      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
        {showPin && update.isPinned && (
          <span className="inline-flex items-center gap-1 font-medium text-brand-navy">
            <Pin className="size-3.5" aria-hidden="true" /> Pinned
          </span>
        )}
        <span>{UPDATE_KIND_LABELS[update.kind]}</span>
        <time dateTime={update.publishedAt}>{formatDateTime(update.publishedAt)}</time>
      </div>
      <div className="grid gap-3 @2xl:grid-cols-2 @2xl:gap-6">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-ink">{update.milestoneName}</span>
            <StatusBadge status={update.status} />
          </div>
          <p>{update.summary}</p>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs font-medium text-muted">
            <span>{update.completionPercent}% complete</span>
            <span>Target {formatDate(update.targetDate)}</span>
          </div>
        </div>
        <dl className="space-y-2 border-t border-edge pt-2 @2xl:border-t-0 @2xl:border-l @2xl:pt-0 @2xl:pl-6">
          <div>
            <dt className="text-xs text-muted">Next action</dt>
            <dd className="whitespace-pre-line">{update.nextAction}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Responsible person</dt>
            <dd>{update.responsibleName}</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
