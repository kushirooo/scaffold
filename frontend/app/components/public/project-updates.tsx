'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, Pin } from 'lucide-react';
import { Button, Card, EmptyState, Message, PageHeader, SkeletonRows, pageContainerClasses } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { APP_TIME_ZONE, formatDateTime } from '@/lib/format';
import { watchPublicUpdates } from '@/lib/stakeholder-updates';
import { fetchPublicUpdates } from '@/services/stakeholderUpdateService';
import type { PublicProgressUpdates, PublicProject } from '@/types/stakeholder-updates';
import { MilestoneDetails, StatusBadge, UpdateSnapshot } from './progress-details';

const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: APP_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
});

// The server evaluates all approved milestones before capping the visible rows at 20.
const PROJECT_STATUS = { RED: 'OVERDUE', YELLOW: 'AT_RISK', GREEN: 'ON_TRACK' } as const;

function ProjectCard({ project }: { project: PublicProject }) {
  return (
    <Card as="article" padded={false} className="overflow-hidden">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-edge bg-canvas/60 px-4 py-4 sm:px-6">
        <h3 className="text-xl font-semibold wrap-anywhere text-ink">{project.name}</h3>
        <StatusBadge status={PROJECT_STATUS[project.health]} />
      </header>
      <ul className="divide-y divide-edge px-4 sm:px-6">
        {project.milestones.map((milestone) => (
          <li key={milestone.milestoneId} className="py-5">
            <MilestoneDetails name={milestone.name} details={milestone} />
          </li>
        ))}
      </ul>
      {project.updates.length > 0 && (
        <details className="group border-t border-edge">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-4 text-sm font-semibold text-brand-navy sm:px-6">
            <ChevronDown aria-hidden="true" className="size-4 group-open:rotate-180" />
            Recent updates ({project.updates.length})
            <span className="ml-auto hidden text-xs font-normal text-muted sm:inline">
              Latest {formatDateTime(project.updates[0].publishedAt)}
            </span>
          </summary>
          <ol className="divide-y divide-edge px-4 sm:px-6">
            {project.updates.map((update) => (
              <li key={update.id} className="border-l-2 border-outline py-4 pl-4">
                <UpdateSnapshot update={update} />
              </li>
            ))}
          </ol>
        </details>
      )}
    </Card>
  );
}

export default function ProjectUpdates() {
  const [feed, setFeed] = useState<PublicProgressUpdates | null>(null);
  const [error, setError] = useState('');
  const pending = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    // Switching tabs can fire both visibilitychange and focus.
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    try {
      const result = await fetchPublicUpdates(controller.signal);
      if (controller.signal.aborted) return;
      setFeed(result);
      setError('');
    } catch (err) {
      if (controller.signal.aborted) return;
      // Never show a stale withdrawn milestone or a private server error.
      setFeed(null);
      setError(err instanceof ApiError && err.status === 429
        ? 'Too many requests. Please wait a minute and try again.'
        : 'Could not load project updates. Please try again.');
    } finally {
      if (pending.current === controller) pending.current = null;
    }
  }, []);

  useEffect(() => watchPublicUpdates(refresh, () => {
    pending.current?.abort();
    pending.current = null;
  }), [refresh]);

  function retry() {
    setError('');
    void refresh();
  }

  return (
    <div className={pageContainerClasses}>
      <PageHeader
        title="Project updates"
        description={feed && (
          <>Updated <time dateTime={feed.generatedAt} title={formatDateTime(feed.generatedAt)}>
            {clock.format(new Date(feed.generatedAt))}
          </time> · refreshes every 5 minutes</>
        )}
        actions={(
          <div className="flex flex-wrap gap-2" role="group" aria-label="Status key">
            <StatusBadge status="ON_TRACK" />
            <StatusBadge status="AT_RISK" />
            <StatusBadge status="OVERDUE" />
            <StatusBadge status="COMPLETED" />
          </div>
        )}
      />
      {error ? (
        <Message action={<Button variant="secondary" size="compact" onClick={retry}>Try Again</Button>}>
          {error}
        </Message>
      ) : !feed ? (
        <SkeletonRows label="Loading project updates…" />
      ) : !feed.projects.length && !feed.pinned.length ? (
        <EmptyState title="No project updates have been published yet." />
      ) : (
        <div className="space-y-8">
          {feed.pinned.length > 0 && (
            <section aria-labelledby="pinned-heading">
              <h2 id="pinned-heading" className="mb-3 flex items-center gap-2 text-xl font-semibold">
                <Pin className="size-5 text-brand-navy" aria-hidden="true" /> Pinned updates
              </h2>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,21rem),1fr))] gap-4">
                {feed.pinned.map((update) => (
                  <Card key={update.id} as="article" className="min-w-0 border-t-4 border-t-brand-navy">
                    <h3 className="mb-2 font-semibold wrap-anywhere text-brand-navy">{update.projectName}</h3>
                    <UpdateSnapshot update={update} showPin={false} />
                  </Card>
                ))}
              </div>
            </section>
          )}
          <section aria-labelledby="projects-heading" className="space-y-4">
            <h2 id="projects-heading" className="text-xl font-semibold">Projects ({feed.projects.length})</h2>
            {feed.projects.map((project) => <ProjectCard key={project.projectId} project={project} />)}
          </section>
        </div>
      )}
    </div>
  );
}
