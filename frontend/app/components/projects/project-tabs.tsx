'use client';

import {
  useCallback,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

export type ProjectTabId = 'overview' | 'analytics' | 'history';

const TABS: { id: ProjectTabId; label: string }[] = [
  { id: 'overview', label: 'Milestones & Tasks' },
  { id: 'analytics', label: 'Delay Analytics' },
  { id: 'history', label: 'Delay History' },
];

function parseTab(value: string | null): ProjectTabId {
  return TABS.find((tab) => tab.id === value)?.id ?? 'overview';
}

interface ProjectTabsProps {
  overview: ReactNode;
  analytics: ReactNode;
  history: ReactNode;
}

export default function ProjectTabs({
  overview,
  analytics,
  history,
}: ProjectTabsProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const active = parseTab(searchParams.get('tab'));
  const [visited, setVisited] = useState<Set<ProjectTabId>>(
    () => new Set([active]),
  );
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  if (!visited.has(active)) {
    setVisited(new Set(visited).add(active));
  }

  const select = useCallback(
    (id: ProjectTabId, focus = false) => {
      router.replace(`?tab=${id}`, { scroll: false });
      if (focus) tabRefs.current[id]?.focus();
    },
    [router],
  );

  const onKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    let next = -1;
    if (event.key === 'ArrowRight') next = (index + 1) % TABS.length;
    else if (event.key === 'ArrowLeft')
      next = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = TABS.length - 1;
    if (next < 0) return;
    event.preventDefault();
    select(TABS[next].id, true);
  };

  const panels: Record<ProjectTabId, ReactNode> = {
    overview,
    analytics,
    history,
  };

  return (
    <div className="space-y-6">
      <div
        role="tablist"
        aria-label="Project sections"
        className="flex gap-1 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm"
      >
        {TABS.map((tab, index) => {
          const selected = tab.id === active;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[tab.id] = el;
              }}
              type="button"
              role="tab"
              id={`project-tab-${tab.id}`}
              aria-selected={selected}
              aria-controls={`project-panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => select(tab.id)}
              onKeyDown={(event) => onKeyDown(event, index)}
              className={`whitespace-nowrap rounded-xl px-4 py-2 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-navy)] ${
                selected
                  ? 'bg-[var(--color-brand-navy)] text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {TABS.map((tab) => (
        <div
          key={tab.id}
          role="tabpanel"
          id={`project-panel-${tab.id}`}
          aria-labelledby={`project-tab-${tab.id}`}
          hidden={tab.id !== active}
          tabIndex={0}
          className="space-y-6 [&>section]:mt-0"
        >
          {visited.has(tab.id) ? panels[tab.id] : null}
        </div>
      ))}
    </div>
  );
}
