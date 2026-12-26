'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { fetchDashboard } from '@/services/dashboardService';
import { updateTaskStatus } from '@/services/taskService';
import { ApiError } from '@/lib/api';
import {
  dashboardMetricCards,
  getDashboardProjectHref,
  sortDashboardProjects,
  sortTeamWorkload,
  sortUpcomingDeadlines,
  type NextTaskActionStatus,
} from '@/lib/dashboard';
import { getTodayKualaLumpur } from '@/lib/tasks';
import { ArrowRight, Plus, RefreshCw } from 'lucide-react';
import CalendarMonth, { DeadlineList } from '@/components/dashboard/calendar-month';
import AiDigestCard from '@/components/dashboard/ai-digest-card';
import EquipmentUsage from '@/components/dashboard/equipment-usage';
import MetricStrip from '@/components/dashboard/metric-strip';
import SystemOverview from '@/components/dashboard/system-overview';
import TeamWorkload from '@/components/dashboard/team-workload';
import WorkerTaskGroups from '@/components/dashboard/worker-task-groups';
import { HealthBadge } from '@/components/dashboard/badges';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Message,
  PageHeader,
  Skeleton,
  SkeletonBlock,
  SkeletonRows,
  buttonClasses,
  cardClasses,
  interactiveTileClasses,
  pageContainerClasses,
} from '@/components/ui';
import { cx } from '@/lib/cx';
import { HEALTH_TONE, TONE_DOT, TONE_TEXT } from '@/lib/tones';
import { HEALTH_STATUS_LABELS } from '@/types/dashboard';
import { useSession } from '@/components/session-provider';
import type { DashboardData, WorkerTaskItem } from '@/types/dashboard';

type SidebarItem = { label: string; href?: string; targetId?: string };

function scrollToSectionById(sectionId: string): void {
  if (typeof document === 'undefined') return;
  document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function EmptyPanel({ text }: { text: string }) {
  return (
    <Card>
      <EmptyState title="No Dashboard Data" description={text} />
    </Card>
  );
}

const overlineClasses = 'px-3 text-xs font-semibold uppercase tracking-caps text-muted';

const sideNavItemClasses =
  'rounded-control px-3 py-2 text-left text-sm font-medium text-body transition-colors hover:bg-canvas hover:text-ink';

function welcomeTitle(fullName: string) {
  return `Welcome, ${fullName}`;
}

function DashboardSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Card key={index} as="div">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="mt-3 h-7 w-16" />
          </Card>
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card as="div">
          <Skeleton className="mb-5 h-5 w-48" />
          <SkeletonRows label="Loading your dashboard…" rows={3} />
        </Card>
        <Card as="div">
          <Skeleton className="mb-5 h-5 w-40" />
          <SkeletonBlock label="Loading deadlines…" lines={5} />
        </Card>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const { user } = useSession();
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actingTaskId, setActingTaskId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;

    const loadInitial = async () => {
      try {
        const data = await fetchDashboard();
        if (!cancelled) {
          setDashboard(data);
          setErrorMessage(null);
        }
      } catch (error) {
        if (!cancelled) {
          setErrorMessage(
            error instanceof ApiError ? error.message : 'Unable to load your dashboard.',
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadInitial();
    return () => {
      cancelled = true;
    };
  }, [user]);

  const handleRetry = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const data = await fetchDashboard();
      setDashboard(data);
    } catch (error) {
      setErrorMessage(error instanceof ApiError ? error.message : 'Unable to load your dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  const handleManualRefresh = useCallback(async () => {
    if (refreshing) return;
    setRefreshing(true);
    setErrorMessage(null);
    try {
      const data = await fetchDashboard();
      setDashboard(data);
    } catch (error) {
      setErrorMessage(error instanceof ApiError ? error.message : 'Unable to load your dashboard.');
    } finally {
      setRefreshing(false);
    }
  }, [refreshing]);

  const handleStatusChange = useCallback(
    async (task: WorkerTaskItem, status: NextTaskActionStatus) => {
      setActingTaskId(task.id);
      setActionError(null);
      try {
        await updateTaskStatus(task.id, { status });
        const data = await fetchDashboard();
        setDashboard(data);
      } catch (error) {
        setActionError(
          error instanceof ApiError ? error.message : 'Unable to update the task. Try again.',
        );
      } finally {
        setActingTaskId(null);
      }
    },
    [],
  );

  if (!user) return null;

  if (loading) {
    return (
      <main className={pageContainerClasses}>
        <PageHeader title={welcomeTitle(user.fullName)} />
        <DashboardSkeleton />
      </main>
    );
  }

  if (errorMessage) {
    return (
      <main className={pageContainerClasses}>
        <PageHeader title={welcomeTitle(user.fullName)} />
        <Message
          tone="error"
          title="Dashboard Unavailable"
          action={
            <Button variant="secondary" size="compact" onClick={() => void handleRetry()}>
              Try Again
            </Button>
          }
        >
          {errorMessage}
        </Message>
      </main>
    );
  }

  if (!dashboard) return null;

  const isAdmin = user.role === 'ADMIN';
  const isPM = user.role === 'PROJECT_MANAGER';
  const isWorker = user.role === 'WORKER';
  const isViewer = user.role === 'VIEWER';
  const today = getTodayKualaLumpur();

  const roleSubtitle = isAdmin
    ? 'System-wide overview of users, projects and work.'
    : isPM
      ? 'Your managed projects, equipment and upcoming deadlines.'
      : isWorker
        ? 'Your tasks and calendar.'
        : 'No dashboard data for this role.';

  const metricCards = dashboardMetricCards(user.role, dashboard);
  const activeProjects = sortDashboardProjects(dashboard.activeProjects ?? []);
  const upcomingDeadlines = sortUpcomingDeadlines(dashboard.upcomingDeadlines ?? []);
  const equipmentUsage = dashboard.equipmentUsage;
  const teamWorkload = sortTeamWorkload(dashboard.teamWorkload ?? []);
  const calendar = dashboard.calendar;
  const systemOverview = dashboard.systemOverview;
  const hasTeamSection = Array.isArray(dashboard.teamWorkload);

  const sidebarItems: SidebarItem[] = isAdmin
    ? [
        { label: 'Overview', targetId: 'system-overview-section' },
      ]
    : isPM
      ? [
          { label: 'Projects', targetId: 'active-projects-section' },
          { label: 'AI Digest', targetId: 'ai-digest-section' },
          ...(calendar ? [{ label: 'Calendar', targetId: 'calendar-section' }] : []),
          ...(equipmentUsage ? [{ label: 'Equipment', targetId: 'equipment-section' }] : []),
          ...(hasTeamSection ? [{ label: 'Team', targetId: 'team-section' }] : []),
        ]
      : isWorker
        ? [
            { label: 'Pending', targetId: 'worker-pending-section' },
            { label: 'In Progress', targetId: 'worker-in-progress-section' },
            { label: 'Completed', targetId: 'worker-completed-section' },
            ...(calendar ? [{ label: 'Calendar', targetId: 'calendar-section' }] : []),
          ]
        : [];

  return (
    <main id="dashboard-top-section" className={pageContainerClasses}>
      <PageHeader
        title={welcomeTitle(user.fullName)}
        description={roleSubtitle}
        actions={
          <Button
            variant="secondary"
            icon={<RefreshCw aria-hidden="true" />}
            loading={refreshing}
            onClick={() => void handleManualRefresh()}
          >
            {refreshing ? 'Refreshing…' : 'Refresh'}
          </Button>
        }
      />

      <div
        className={cx(
          'grid gap-4',
          sidebarItems.length > 0 ? 'lg:grid-cols-[220px_minmax(0,1fr)]' : 'grid-cols-1',
        )}
      >
        {sidebarItems.length > 0 && (
          <aside
            aria-label="Dashboard sections"
            className={cardClasses({
              padded: false,
              className:
                'p-4 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:self-start lg:overflow-y-auto',
            })}
          >
            <p className={overlineClasses}>Workspace</p>
            <nav className="mt-2 flex flex-wrap gap-1 lg:flex-col">
              {sidebarItems.map((item) =>
                item.href ? (
                  <Link key={item.label} href={item.href} className={sideNavItemClasses}>
                    {item.label}
                  </Link>
                ) : (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => item.targetId && scrollToSectionById(item.targetId)}
                    className={sideNavItemClasses}
                  >
                    {item.label}
                  </button>
                ),
              )}
            </nav>

            {(isPM || isWorker) && (
              <div className="mt-6 hidden border-t border-edge pt-4 lg:block">
                <p className={overlineClasses}>Status Legend</p>
                <ul className="mt-3 space-y-2 px-3 text-xs text-body">
                  <li className="flex items-center gap-2">
                    <span className={cx('size-2 rounded-full', TONE_DOT[HEALTH_TONE.RED])} aria-hidden="true" />
                    <span>{HEALTH_STATUS_LABELS.RED} (overdue)</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <span className={cx('size-2 rounded-full', TONE_DOT[HEALTH_TONE.YELLOW])} aria-hidden="true" />
                    <span>{HEALTH_STATUS_LABELS.YELLOW} (≤3 days)</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <span className={cx('size-2 rounded-full', TONE_DOT[HEALTH_TONE.GREEN])} aria-hidden="true" />
                    <span>{HEALTH_STATUS_LABELS.GREEN}</span>
                  </li>
                </ul>
              </div>
            )}
          </aside>
        )}

        <div className="min-w-0 space-y-4">
          <MetricStrip cards={metricCards} />

          {isAdmin &&
            (systemOverview ? (
              <SystemOverview overview={systemOverview} />
            ) : (
              <EmptyPanel text="No dashboard data is available for your role." />
            ))}

          {isPM && (
            <div className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,1fr)]">
              <Card id="active-projects-section" aria-labelledby="active-projects-heading">
                <CardHeader
                  title="My Active Projects"
        headingId="active-projects-heading"
                  description="Active projects you manage."
                  actions={<Badge dot={false}>{activeProjects.length} Active</Badge>}
                />

                {activeProjects.length === 0 ? (
                  <EmptyState
                    title="No Active Projects Yet"
                    description="Projects you manage will appear here."
                    action={
                      <Link
                        href="/projects/new"
                        className={buttonClasses({ size: 'compact' })}
                      >
                        <Plus aria-hidden="true" />
                        New Project
                      </Link>
                    }
                  />
                ) : (
                  <div className="space-y-3">
                    {activeProjects.map((project) => {
                      const href = getDashboardProjectHref(project.id, user.role);
                      const percent =
                        project.totalTasks > 0
                          ? Math.floor((100 * project.completedTasks) / project.totalTasks)
                          : 0;
                      const isRed = project.healthStatus === 'RED';

                      // One destination: the whole tile is the link (stretched link).
                      return (
                        <article
                          key={project.id}
                          className={cx(
                            // tileClasses() shape; overdue projects swap in the danger box colours.
                            'relative rounded-tile border p-4',
                            isRed ? 'border-danger-edge bg-danger-box' : 'border-edge bg-surface',
                            href && interactiveTileClasses,
                          )}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <h3 className="text-base font-semibold text-ink">
                              {href ? (
                                <Link
                                  href={href}
                                  className="after:absolute after:inset-0 after:rounded-tile hover:text-brand-navy"
                                >
                                  {project.name}
                                </Link>
                              ) : (
                                project.name
                              )}
                            </h3>
                            <HealthBadge status={project.healthStatus} />
                          </div>

                          <div className="mt-3">
                            <div className="mb-1 flex items-center justify-between text-xs text-muted">
                              <span>
                                <span className="font-mono tabular-nums text-body">
                                  {project.completedTasks}/{project.totalTasks}
                                </span>{' '}
                                tasks complete
                              </span>
                              <span className="font-mono font-semibold tabular-nums text-ink">
                                {percent}%
                              </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-edge">
                              <div
                                className={cx(
                                  'h-full rounded-full transition-all duration-200',
                                  TONE_DOT[HEALTH_TONE[project.healthStatus]],
                                )}
                                style={{ width: `${percent}%` }}
                              />
                            </div>
                          </div>

                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-edge pt-3 text-xs text-muted">
                            <div className="flex flex-wrap gap-4">
                              <span
                                className={
                                  project.overdueTasks > 0
                                    ? cx('font-semibold', TONE_TEXT.danger)
                                    : undefined
                                }
                              >
                                Overdue tasks:{' '}
                                <span className="font-mono tabular-nums">{project.overdueTasks}</span>
                              </span>
                              <span
                                className={
                                  project.overdueMilestones > 0
                                    ? cx('font-semibold', TONE_TEXT.danger)
                                    : undefined
                                }
                              >
                                Overdue milestones:{' '}
                                <span className="font-mono tabular-nums">
                                  {project.overdueMilestones}
                                </span>
                              </span>
                            </div>
                            {href && (
                              <span
                                aria-hidden="true"
                                className="inline-flex items-center gap-1 text-sm font-medium text-brand-navy"
                              >
                                Open Project
                                <ArrowRight aria-hidden="true" className="size-4" />
                              </span>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </Card>

              <Card id="upcoming-deadlines-section" aria-labelledby="upcoming-deadlines-heading">
                <CardHeader
                  title="Upcoming Deadlines"
        headingId="upcoming-deadlines-heading"
                  description="Overdue and due within 7 days."
                  actions={<Badge dot={false}>{upcomingDeadlines.length}</Badge>}
                />

                {upcomingDeadlines.length === 0 ? (
                  <EmptyState
                    title="No Upcoming Deadlines"
                    description="Nothing is overdue or due in the next 7 days."
                  />
                ) : (
                  <DeadlineList items={upcomingDeadlines} />
                )}
              </Card>
            </div>
          )}

          {isPM && <AiDigestCard />}

          {isPM && calendar && <CalendarMonth calendar={calendar} today={today} />}

          {isPM && equipmentUsage && <EquipmentUsage usage={equipmentUsage} />}

          {isPM && hasTeamSection && <TeamWorkload items={teamWorkload} />}

          {isWorker && (
            <WorkerTaskGroups
              myTasks={dashboard.myTasks}
              actingTaskId={actingTaskId}
              actionError={actionError}
              onStatusChange={handleStatusChange}
            />
          )}

          {isWorker && calendar && <CalendarMonth calendar={calendar} today={today} />}

          {isViewer && <EmptyPanel text="No dashboard data is available for your role." />}
        </div>
      </div>
    </main>
  );
}
