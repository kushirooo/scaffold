'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  CircleCheck,
  CirclePause,
  FolderKanban,
  LayoutGrid,
  List,
  Plus,
  RefreshCw,
  Search,
  Activity,
} from 'lucide-react';
import ProjectManagerGuard from '@/components/project-manager-guard';
import {
  Badge,
  Button,
  Card,
  Dialog,
  EmptyState,
  Input,
  Message,
  PageHeader,
  Segmented,
  Select,
  SkeletonRows,
  TableCard,
  buttonClasses,
  pageContainerClasses,
  sectionTitleClasses,
  tableClasses,
} from '@/components/ui';
import { cx } from '@/lib/cx';
import { formatDate } from '@/lib/format';
import { PROJECT_STATUS_TONE } from '@/lib/tones';
import { Project } from '../../types/project';
import {
  fetchArchivedProjects,
  archiveProject,
  restoreProject,
  fetchProjects,
} from '../../services/projectService';
import {
  RESTORE_WINDOW_DAYS,
  isRestoreExpired,
  restoreDeadline,
  restoreStatusLabel,
} from '../../lib/projects';

const ALL_STATUSES = 'All Statuses';

type ViewMode = 'cards' | 'table';
type SortKey = 'updated-desc' | 'updated-asc' | 'name-asc';

function ProjectsPageContent() {
  const router = useRouter();
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeTab, setActiveTab] = useState<'active' | 'archived'>('active');
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [deleteModalId, setDeleteModalId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<Project['status'] | typeof ALL_STATUSES>(
    ALL_STATUSES,
  );
  const [sortKey, setSortKey] = useState<SortKey>('updated-desc');
  const [viewMode, setViewMode] = useState<ViewMode>('cards');

  const isArchivedTab = activeTab === 'archived';

  const activeProj = projects.filter((p) => !p.isArchived).length;
  const inactiveProj = projects.filter((p) => p.status == 'On Hold').length;
  const completedProj = projects.filter((p) => p.status == 'Completed').length;

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setErrorMessage(null);
      try {
        const data = activeTab === 'active'
          ? await fetchProjects()
          : await fetchArchivedProjects();
        if (!cancelled) {
          setProjects(activeTab === 'active' ? data.filter((p) => !p.isArchived) : data);
        }
      } catch (err) {
        console.error(err);
        if (!cancelled) {
          setErrorMessage(err instanceof Error ? err.message : 'Unable to load projects.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [activeTab, refreshKey]);

  const statusOptions = useMemo(
    () => Array.from(new Set(projects.map((p) => p.status))).sort(),
    [projects],
  );
  const effectiveStatus =
    statusFilter !== ALL_STATUSES && statusOptions.includes(statusFilter)
      ? statusFilter
      : ALL_STATUSES;
  const hasFilters = query.trim() !== '' || effectiveStatus !== ALL_STATUSES;

  const filteredProjects = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = projects.filter((p) => {
      const matchesQuery =
        !q || `${p.name} ${p.description ?? ''} ${p.id}`.toLowerCase().includes(q);
      const matchesStatus = effectiveStatus === ALL_STATUSES || p.status === effectiveStatus;
      return matchesQuery && matchesStatus;
    });
    return [...matches].sort((a, b) => {
      if (sortKey === 'name-asc') return a.name.localeCompare(b.name);
      const diff = new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime();
      return sortKey === 'updated-asc' ? diff : -diff;
    });
  }, [projects, query, effectiveStatus, sortKey]);

  const clearFilters = () => {
    setQuery('');
    setStatusFilter(ALL_STATUSES);
  };

  const switchTab = (tab: 'active' | 'archived') => {
    if (tab === activeTab) return;
    setLoading(true);
    setStatusFilter(ALL_STATUSES);
    setActiveTab(tab);
  };

  const handleDelete = async (id: string) => {
    try {
      await archiveProject(id);
      setDeleteModalId(null);
      setLoading(true);
      setRefreshKey((key) => key + 1);
    } catch (err) {
      console.error(err);
      setErrorMessage(err instanceof Error ? err.message : 'Unable to archive this project.');
    }
  };

  const handleRestore = async (id: string) => {
    try {
      await restoreProject(id);
      setLoading(true);
      setRefreshKey((key) => key + 1);
    } catch (err) {
      console.error(err);
      setErrorMessage(err instanceof Error ? err.message : 'Unable to restore this project.');
    }
  };

  const getRestoreState = (project: Project) => {
    const deadline = restoreDeadline(project.archivedAt);
    const canRestore = deadline !== null && !isRestoreExpired(project.archivedAt);
    return { deadline, canRestore };
  };

  const renderRestoreButton = (project: Project) => {
    const { deadline, canRestore } = getRestoreState(project);
    return (
      <Button
        variant="secondary"
        size="compact"
        onClick={() => void handleRestore(project.id)}
        disabled={!canRestore}
      >
        {!canRestore ? (deadline === null ? 'Restore Unavailable' : 'Restore Expired') : 'Restore'}
      </Button>
    );
  };

  const renderEditArchive = (project: Project) => (
    <>
      <Link
        href={`/projects/${project.id}/edit`}
        className={buttonClasses({ variant: 'secondary', size: 'compact' })}
      >
        Edit
      </Link>
      <Button variant="danger-soft" size="compact" onClick={() => setDeleteModalId(project.id)}>
        Archive
      </Button>
    </>
  );

  const renderRestoreLabel = (project: Project, canRestore: boolean) => (
    <p className={cx('font-mono text-xs', canRestore ? 'text-muted' : 'text-danger-text')}>
      {restoreStatusLabel(project.archivedAt)}
    </p>
  );

  const renderCard = (project: Project) => {
    const { canRestore } = getRestoreState(project);
    return (
      <Card
        as="article"
        key={project.id}
        className={cx(
          'group relative flex flex-col justify-between',
          !isArchivedTab && 'transition-colors hover:border-brand-navy/40',
        )}
      >
        <div>
          <div className="mb-3 flex items-start justify-between gap-3">
            <Badge tone={PROJECT_STATUS_TONE[project.status] ?? 'neutral'}>{project.status}</Badge>
            <span className="pt-1 font-mono text-xs text-muted">
              Updated {formatDate(project.updatedAt)}
            </span>
          </div>

          {isArchivedTab ? (
            <h2 className={sectionTitleClasses}>{project.name}</h2>
          ) : (
            <Link
              href={`/projects/${project.id}`}
              className="after:absolute after:inset-0 after:rounded-card"
            >
              <h2 className={cx(sectionTitleClasses, 'transition-colors group-hover:text-brand-navy')}>
                {project.name}
              </h2>
            </Link>
          )}
          <p className="mt-2 line-clamp-2 text-sm text-body">{project.description}</p>
        </div>

        {isArchivedTab ? (
          <div className="mt-6 flex items-center justify-between gap-3 border-t border-divider pt-4">
            {renderRestoreLabel(project, canRestore)}
            {renderRestoreButton(project)}
          </div>
        ) : (
          <div className="mt-6 flex items-center justify-between gap-3 border-t border-divider pt-4">
            <span
              aria-hidden="true"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-navy group-hover:underline"
            >
              View Details
              <ArrowRight className="size-4" />
            </span>

            <div className="relative z-10 flex gap-2">{renderEditArchive(project)}</div>
          </div>
        )}
      </Card>
    );
  };

  const renderRow = (project: Project) => {
    const { canRestore } = getRestoreState(project);
    return (
      <tr
        key={project.id}
        onClick={isArchivedTab ? undefined : () => router.push(`/projects/${project.id}`)}
        className={cx(tableClasses.row, !isArchivedTab && 'cursor-pointer')}
      >
        <td className={tableClasses.td}>
          {isArchivedTab ? (
            <p className="max-w-[340px] truncate font-semibold text-ink">{project.name}</p>
          ) : (
            <Link
              href={`/projects/${project.id}`}
              onClick={(e) => e.stopPropagation()}
              className="block max-w-[340px] truncate font-semibold text-ink hover:text-brand-navy"
            >
              {project.name}
            </Link>
          )}
          <p className="mt-0.5 max-w-[340px] truncate text-xs text-muted">{project.description}</p>
        </td>
        <td className={tableClasses.td}>
          <Badge tone={PROJECT_STATUS_TONE[project.status] ?? 'neutral'}>{project.status}</Badge>
        </td>
        <td className={cx(tableClasses.td, 'whitespace-nowrap font-mono tabular-nums')}>
          {formatDate(project.updatedAt)}
        </td>
        {isArchivedTab ? (
          <td className={tableClasses.td}>{renderRestoreLabel(project, canRestore)}</td>
        ) : null}
        <td className={tableClasses.td} onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center justify-end gap-2">
            {isArchivedTab ? renderRestoreButton(project) : renderEditArchive(project)}
          </div>
        </td>
      </tr>
    );
  };

  const refresh = () => {
    setLoading(true);
    setRefreshKey((key) => key + 1);
  };

  return (
    <main className={pageContainerClasses}>
      <PageHeader
        title="Projects"
        description="Manage projects across Raf Consult."
        actions={
          <>
            <Button
              variant="secondary"
              icon={<RefreshCw aria-hidden="true" />}
              onClick={refresh}
              disabled={loading}
            >
              {loading ? 'Refreshing…' : 'Refresh'}
            </Button>
            <Link href="/projects/new" className={buttonClasses({ variant: 'primary' })}>
              <Plus aria-hidden="true" />
              New Project
            </Link>
          </>
        }
      />

      <Segmented
        label="Project folder"
        className="mb-6"
        value={activeTab}
        onChange={switchTab}
        options={[
          { value: 'active', label: 'Active Projects' },
          { value: 'archived', label: 'Archived' },
        ]}
      />

      <section aria-label="Project totals" className="mb-6 grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total Projects" value={projects.length} icon={<FolderKanban aria-hidden="true" />} />
        <StatCard label="Active Projects" value={activeProj} icon={<Activity aria-hidden="true" />} />
        <StatCard label="On Hold" value={inactiveProj} icon={<CirclePause aria-hidden="true" />} />
        <StatCard label="Completed" value={completedProj} icon={<CircleCheck aria-hidden="true" />} />
      </section>

      {errorMessage ? (
        <Message
          tone="error"
          action={
            <Button variant="secondary" size="compact" onClick={refresh}>
              Try Again
            </Button>
          }
        >
          {errorMessage}
        </Message>
      ) : (
        <>
          <section className="mb-6 flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
            <div>
              <h2 className={sectionTitleClasses}>
                {isArchivedTab ? 'Archived Projects' : 'Active Projects'}
              </h2>
              <p className="mt-1 text-sm text-muted">
                {filteredProjects.length}{' '}
                {filteredProjects.length === 1 ? 'project' : 'projects'}{' '}
                {hasFilters ? 'match the current filters' : 'in this section'}
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
              <div className="relative min-w-0 sm:w-64">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted"
                />
                <Input
                  fieldSize="compact"
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search name, description or ID"
                  aria-label="Search projects"
                  className="pl-11 text-sm"
                />
              </div>

              <Select
                fieldSize="compact"
                wrapperClassName="sm:w-44"
                className="text-sm"
                value={effectiveStatus}
                onChange={(event) =>
                  setStatusFilter(event.target.value as Project['status'] | typeof ALL_STATUSES)
                }
                aria-label="Filter by status"
              >
                <option>{ALL_STATUSES}</option>
                {statusOptions.map((status) => (
                  <option key={status}>{status}</option>
                ))}
              </Select>

              <Select
                fieldSize="compact"
                wrapperClassName="sm:w-48"
                className="text-sm"
                value={sortKey}
                onChange={(event) => setSortKey(event.target.value as SortKey)}
                aria-label="Sort projects"
              >
                <option value="updated-desc">Recently Updated</option>
                <option value="updated-asc">Oldest Updated</option>
                <option value="name-asc">Name A–Z</option>
              </Select>

              <Segmented
                label="Project view"
                value={viewMode}
                onChange={setViewMode}
                options={[
                  { value: 'table', label: null, icon: <List aria-hidden="true" />, ariaLabel: 'List view' },
                  { value: 'cards', label: null, icon: <LayoutGrid aria-hidden="true" />, ariaLabel: 'Tile view' },
                ]}
              />
            </div>
          </section>

          {loading ? (
            <SkeletonRows label="Loading projects…" rows={4} />
          ) : projects.length === 0 ? (
            isArchivedTab ? (
              <EmptyState
                title="No Archived Projects"
                description={`Archived projects stay restorable here for ${RESTORE_WINDOW_DAYS} days.`}
              />
            ) : (
              <EmptyState
                title="No Projects Yet"
                description="Create the first project to start tracking its tasks and budget."
                action={
                  <Link href="/projects/new" className={buttonClasses({ variant: 'primary' })}>
                    <Plus aria-hidden="true" />
                    New Project
                  </Link>
                }
              />
            )
          ) : filteredProjects.length === 0 ? (
            <EmptyState
              icon={<Search aria-hidden="true" />}
              title="No Projects Found"
              description="Nothing matches your search or filters. Try different keywords or clear the filters."
              action={
                <Button variant="secondary" onClick={clearFilters}>
                  Clear Filters
                </Button>
              }
            />
          ) : viewMode === 'cards' ? (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {filteredProjects.map(renderCard)}
            </div>
          ) : (
            <TableCard>
              <table className={cx(tableClasses.table, 'min-w-[720px]')}>
                <thead>
                  <tr className={tableClasses.headRow}>
                    <th className={tableClasses.th}>Project</th>
                    <th className={tableClasses.th}>Status</th>
                    <th className={tableClasses.th}>Updated</th>
                    {isArchivedTab ? <th className={tableClasses.th}>Restore Window</th> : null}
                    <th className={cx(tableClasses.th, 'text-right')}>Actions</th>
                  </tr>
                </thead>
                <tbody>{filteredProjects.map(renderRow)}</tbody>
              </table>
            </TableCard>
          )}
        </>
      )}

      <Dialog
        open={deleteModalId !== null}
        onClose={() => setDeleteModalId(null)}
        title="Archive Project?"
        titleId="archive-project-title"
        size="sm"
        role="alertdialog"
        description={`The project moves to the Archived folder. You can restore it within ${RESTORE_WINDOW_DAYS} days.`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteModalId(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (deleteModalId) void handleDelete(deleteModalId);
              }}
            >
              Archive Project
            </Button>
          </>
        }
      />
    </main>
  );
}

function StatCard({ label, value, icon }: { label: string; value: number; icon: React.ReactNode }) {
  return (
    <Card as="article">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm text-muted">{label}</p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-ink">{value}</p>
        </div>
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-canvas text-body [&_svg]:size-5">
          {icon}
        </span>
      </div>
    </Card>
  );
}

export default function ProjectsPage() {
  return (
    <ProjectManagerGuard>
      <ProjectsPageContent />
    </ProjectManagerGuard>
  );
}
