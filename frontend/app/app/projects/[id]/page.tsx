'use client';

import React, {
  Suspense,
  useRef,
  useState,
  useEffect,
  useCallback,
  useMemo,
} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Project, ProjectAssignableUser, ProjectRole } from '@/types/project';
import { Milestone } from '@/types/milestone';
import type { BudgetSummary } from '@/types/budget';
import {
  fetchProject,
  fetchAssignedProjects,
  fetchAssignableWorkers,
  assignProjectMember,
  removeProjectMember,
} from '@/services/projectService';
import { fetchProjectMilestones } from '@/services/milestoneService';
import { fetchProjectEquipmentCost } from '@/services/equipmentService';
import { formatUnits } from '@/lib/equipment';
import { formatCurrency } from '@/lib/projects';
import { Info, Pencil } from 'lucide-react';
import {
  Avatar,
  BackLink,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  Message,
  PageHeader,
  Select,
  Skeleton,
  SkeletonBlock,
  buttonClasses,
  pageContainerClasses,
} from '@/components/ui';
import { cx } from '@/lib/cx';
import { formatDate } from '@/lib/format';
import { PROJECT_STATUS_TONE, ROLE_TONE, TONE_BOX } from '@/lib/tones';
import { canViewBudgetSummary, canViewBudgetTab } from '@/lib/project-tabs';
import { getProjectBudgetSummary } from '@/services/budgetService';
import { useSession } from '@/components/session-provider';
import ProjectMilestonesSection from '@/components/milestones/project-milestones-section';
import ProjectTasksSection from '@/components/tasks/project-tasks-section';
import ProjectTabs from '@/components/projects/project-tabs';
import { ProjectGalleryPanel } from '@/components/gallery/project-gallery-panel';
import { ProjectImpactPanel } from '@/components/impact/impact-panels';
import AiInsights from '@/components/projects/ai-insights';
import LogDelayForm from '@/components/delays/log-delays-form';
import DelayHistory from '@/components/delays/delay-history';
import DelayAnalytics from '@/components/delays/delay-analytics';
import {
  DelayAnalysisPanel,
  type DelayAnalysisPageAction,
} from '@/components/delays/delay-analysis-panel';
import type { DelayTargetType } from '@/types/delay';
import { ProjectExpensesSection } from '@/components/expenses/project-expenses-section';
import { ProjectSummaryCompact } from '@/components/budget/project-summary-compact';
import { ProjectSummaryDetailed } from '@/components/budget/project-summary-detailed';
import { canAccessProjectAiInsights } from '@/lib/ai-summary-helpers';

export default function ProjectDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [projectId, setProjectId] = useState<string>('');
  const [project, setProject] = useState<Project | null>(null);
  const [equipmentCost, setEquipmentCost] = useState<number | null>(null);
  const [assignedEquipmentQuantity, setAssignedEquipmentQuantity] = useState(0);
  const [equipmentCostLoading, setEquipmentCostLoading] = useState(false);
  const [equipmentCostError, setEquipmentCostError] = useState<string | null>(null);
  const [availableUsers, setAvailableUsers] = useState<ProjectAssignableUser[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [selectedRole, setSelectedRole] = useState<ProjectRole>('Member');
  const [loading, setLoading] = useState<boolean>(true);
  const [notification, setNotification] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [memberError, setMemberError] = useState<string | null>(null);
  const [isAssigning, setIsAssigning] = useState(false);
  const [removingMemberId, setRemovingMemberId] = useState<string | null>(null);

  // US06 – Milestones state shared between ProjectMilestonesSection & ProjectTasksSection
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [milestonesLoading, setMilestonesLoading] = useState<boolean>(true);
  const [milestonesError, setMilestonesError] = useState<string | null>(null);
  const [milestonesReloadTick, setMilestonesReloadTick] = useState<number>(0);

  // US09 – budget summary (contract 11.1), owning PM only, fetched fresh on every load
  const [budgetSummary, setBudgetSummary] = useState<BudgetSummary | null>(null);
  const [budgetSummaryLoading, setBudgetSummaryLoading] = useState(false);
  const [budgetSummaryError, setBudgetSummaryError] = useState<string | null>(
    null,
  );
  const summaryRequestRef = useRef(0);

  const router = useRouter();
  const { user } = useSession();
  const userId = user?.id;
  const isProjectManager = user?.role === 'PROJECT_MANAGER';
  const isWorker = user?.role === 'WORKER';
  const canAccessProjectPage = isProjectManager || isWorker;
  const canManageMembers = Boolean(
    isProjectManager && userId && project && project.ownerId === userId,
  );
  const canViewAiInsights = canAccessProjectAiInsights(
    user?.role,
    userId,
    project?.ownerId,
  );
  // US17 – bumped after a delay is logged so analytics and history reload
  const [delayRefreshKey, setDelayRefreshKey] = useState(0);
  const [delayNotice, setDelayNotice] = useState<string | null>(null);

  // US11 – a suggestion button asks an existing form to open. The id makes a repeat click count.
  const requestCounter = useRef(0);
  const [taskEditRequest, setTaskEditRequest] = useState<{
    id: number;
    taskId: string;
  } | null>(null);
  const [milestoneEditRequest, setMilestoneEditRequest] = useState<{
    id: number;
    milestoneId: string;
  } | null>(null);
  const [logDelayRequest, setLogDelayRequest] = useState<{
    id: number;
    target: { targetType: DelayTargetType; targetId: string } | null;
  } | null>(null);

  useEffect(() => {
    Promise.resolve(params).then((resolvedParams) => {
      setProjectId(resolvedParams.id);
    });
  }, [params]);

  useEffect(() => {
    if (!projectId || !canAccessProjectPage) return;
    let cancelled = false;

    const load = async () => {
      try {
        if (isProjectManager) {
          const current = await fetchProject(projectId);
          if (cancelled) return;
          setErrorMessage(null);
          setProject(current);
          if (current.ownerId !== userId) return;
          try {
            const users = await fetchAssignableWorkers();
            if (!cancelled) setAvailableUsers(users);
          } catch (err) {
            if (!cancelled) {
              setMemberError(
                err instanceof Error
                  ? err.message
                  : 'Unable to load active workers.',
              );
            }
          }
        } else if (isWorker) {
          const assigned = await fetchAssignedProjects();
          if (cancelled) return;
          const match = assigned.find((p) => p.id === projectId) ?? null;
          if (!match) {
            setErrorMessage('You do not have access to this project.');
            setProject(null);
          } else {
            setErrorMessage(null);
            setProject(match);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(
            err instanceof Error
              ? err.message
              : 'Unable to load project details.',
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [projectId, userId, isProjectManager, isWorker, canAccessProjectPage]);

  const triggerMilestonesReload = useCallback(() => {
    setMilestonesLoading(true);
    setMilestonesError(null);
    setMilestonesReloadTick((t) => t + 1);
  }, []);

  const handleDelayLogged = useCallback((message: string) => {
    setDelayNotice(message);
    setDelayRefreshKey((key) => key + 1);
  }, []);

  const handleSuggestionAction = useCallback(
    (action: DelayAnalysisPageAction) => {
      const id = ++requestCounter.current;
      if (action.kind === 'task-dialog') {
        // The edit dialog lives in the Milestones & Tasks tab.
        router.replace('?tab=overview', { scroll: false });
        setTaskEditRequest({ id, taskId: action.taskId });
      } else if (action.kind === 'milestone-dialog') {
        router.replace('?tab=overview', { scroll: false });
        setMilestoneEditRequest({ id, milestoneId: action.milestoneId });
      } else if (action.kind === 'team-panel') {
        const panel = document.getElementById('team-members-panel');
        panel?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        panel?.focus({ preventScroll: true });
      } else {
        setLogDelayRequest({ id, target: action.target });
      }
    },
    [router],
  );

  // The success banner dismisses itself after 5 seconds.
  useEffect(() => {
    if (!delayNotice) return;
    const timer = setTimeout(() => setDelayNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [delayNotice]);

  useEffect(() => {
    if (!project?.id) return;
    let cancelled = false;

    fetchProjectMilestones(project.id)
      .then((list) => {
        if (!cancelled) {
          setMilestones(list);
          setMilestonesError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setMilestonesError(
            err instanceof Error
              ? err.message
              : 'Unable to load project milestones.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setMilestonesLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [project?.id, milestonesReloadTick]);

  // US07 – Load project equipment cost
useEffect(() => {
  if (!project?.id || !isProjectManager) return;

  let cancelled = false;

  const loadEquipmentCost = async () => {
    setEquipmentCostLoading(true);
    setEquipmentCostError(null);

    try {
      const result = await fetchProjectEquipmentCost(project.id);

      if (!cancelled) {
        setEquipmentCost(result.equipmentCost);
        setAssignedEquipmentQuantity(result.assignedQuantity);
      }
    } catch (err) {
      if (!cancelled) {
        setEquipmentCostError(
          err instanceof Error
            ? err.message
            : 'Unable to load project equipment cost.',
        );
      }
    } finally {
      if (!cancelled) {
        setEquipmentCostLoading(false);
      }
    }
  };

  void loadEquipmentCost();

  return () => {
    cancelled = true;
  };
}, [project?.id, isProjectManager]);

  const summaryProjectId = project?.id;
  const summaryAllowed = canViewBudgetSummary(user, project);

  // Contract §11.1 / AC6: fetch on page load and again after every expense action.
  const loadBudgetSummary = useCallback(async () => {
    if (!summaryProjectId) return;
    const requestId = ++summaryRequestRef.current;
    setBudgetSummaryLoading(true);
    try {
      const next = await getProjectBudgetSummary(summaryProjectId);
      if (requestId !== summaryRequestRef.current) return;
      setBudgetSummary(next);
      setBudgetSummaryError(null);
    } catch (err) {
      if (requestId !== summaryRequestRef.current) return;
      setBudgetSummaryError(
        err instanceof Error ? err.message : 'Unable to load budget summary.',
      );
    } finally {
      if (requestId === summaryRequestRef.current) {
        setBudgetSummaryLoading(false);
      }
    }
  }, [summaryProjectId]);

  useEffect(() => {
    if (!summaryAllowed) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load on mount
    void loadBudgetSummary();
    const requests = summaryRequestRef;
    return () => {
      requests.current += 1; // drop any in-flight response after unmount/change
    };
  }, [summaryAllowed, loadBudgetSummary]);

  const milestoneOptions = useMemo(
    () => milestones.map((m) => ({ id: m.id, name: m.name })),
    [milestones],
  );

  const handleAssignMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageMembers || !selectedUserId || !project || isAssigning) return;

    setMemberError(null);
    setNotification(null);
    setIsAssigning(true);
    try {
      const newMember = await assignProjectMember(
        project.id,
        selectedUserId,
        selectedRole,
      );
      setProject((current) =>
        current
          ? { ...current, members: [...current.members, newMember] }
          : current,
      );

      const assignedUser = availableUsers.find((u) => u.id === selectedUserId);
      setNotification(
        `${assignedUser?.name || 'Worker'} was assigned as ${selectedRole}.`,
      );
      setSelectedUserId('');
    } catch (err) {
      setMemberError(
        err instanceof Error ? err.message : 'Failed to assign worker.',
      );
    } finally {
      setIsAssigning(false);
    }
  };

  const handleRemoveMember = async (memberUserId: string) => {
    if (!canManageMembers || !project || removingMemberId) return;
    setMemberError(null);
    setNotification(null);
    setRemovingMemberId(memberUserId);
    try {
      await removeProjectMember(project.id, memberUserId);
      setProject((current) =>
        current
          ? {
              ...current,
              members: current.members.filter(
                (member) => member.userId !== memberUserId,
              ),
            }
          : current,
      );
      setNotification(
        'Worker removed from this project. Their other project assignments are unchanged.',
      );
    } catch (err) {
      setMemberError(
        err instanceof Error ? err.message : 'Failed to remove worker.',
      );
    } finally {
      setRemovingMemberId(null);
    }
  };

  const unassignedUsers = availableUsers.filter(
    (u) => !project?.members.some((member) => member.userId === u.id),
  );

  if (!canAccessProjectPage) {
    return (
      <main className={pageContainerClasses}>
        <div className="space-y-4">
          <Message tone="error">You do not have access to this project.</Message>
          <BackLink href="/dashboard">Back to Dashboard</BackLink>
        </div>
      </main>
    );
  }

  if (loading) {
    return (
      <main className={pageContainerClasses}>
        <SkeletonBlock label="Loading project details…" lines={6} />
      </main>
    );
  }

  if (!project) {
    return (
      <main className={pageContainerClasses}>
        <div className="space-y-4">
          {errorMessage ? (
            <Message tone="error">{errorMessage}</Message>
          ) : (
            <EmptyState title="Project Not Found" description="This project does not exist or was archived." />
          )}
          <BackLink href={isProjectManager ? '/projects' : '/dashboard'}>
            {isProjectManager ? 'Back to Projects' : 'Back to Dashboard'}
          </BackLink>
        </div>
      </main>
    );
  }

  const showBudgetTab = canViewBudgetTab(user, project);
  // Owning PM sees the US09 summary card instead of the plain Budget row.
  const showBudgetSummary = summaryAllowed;
  const showBudgetCard =
    isProjectManager && !showBudgetSummary && project.budget !== undefined;

  const loadingValue = (
    <>
      <span className="sr-only">Loading…</span>
      <Skeleton className="ml-auto h-4 w-20" />
    </>
  );

  return (
    <main
      className={cx(
        pageContainerClasses,
        'print:max-w-none print:bg-white print:p-0',
      )}
    >
      <PageHeader
        className="print:hidden"
        back={
          <BackLink href={isProjectManager ? '/projects' : '/dashboard'}>
            {isProjectManager ? 'Back to Projects' : 'Back to Dashboard'}
          </BackLink>
        }
        title={project.name}
        description={
          <span className="flex flex-wrap items-center gap-3">
            <Badge tone={PROJECT_STATUS_TONE[project.status] ?? 'neutral'}>
              {project.status}
            </Badge>
            {project.description ? <span>{project.description}</span> : null}
          </span>
        }
        actions={
          canManageMembers ? (
            <Link
              href={`/projects/${project.id}/edit`}
              className={buttonClasses({ variant: 'primary' })}
            >
              <Pencil aria-hidden="true" />
              Edit Project
            </Link>
          ) : undefined
        }
      />

      {(notification || delayNotice || (isProjectManager && !canManageMembers)) && (
        <div className="mb-4 space-y-3 print:hidden">
          {notification && <Message tone="success">{notification}</Message>}
          {delayNotice && <Message tone="success">{delayNotice}</Message>}
          {isProjectManager && !canManageMembers && (
            <div
              role="note"
              className={cx(
                'flex items-start gap-2.5 rounded-message border px-4 py-3 text-sm',
                TONE_BOX.info,
              )}
            >
              <Info aria-hidden="true" className="mt-0.5 size-[18px] shrink-0" />
              <p>
                This project is read-only for you. Only the project owner can
                change its team.
              </p>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start print:block">
        <div className="min-w-0">
          <Suspense fallback={null}>
            <ProjectTabs
              publicPage={
                canManageMembers ? (
                  <>
                    <ProjectGalleryPanel key={`gallery-${project.id}`} projectId={project.id} />
                    <ProjectImpactPanel key={`impact-${project.id}`} projectId={project.id} />
                  </>
                ) : undefined
              }
              overview={
                <>
                  <ProjectMilestonesSection
                    projectId={project.id}
                    isProjectOwnerPM={canManageMembers}
                    milestones={milestones}
                    loading={milestonesLoading}
                    loadError={milestonesError}
                    onRetry={triggerMilestonesReload}
                    onMilestonesChanged={triggerMilestonesReload}
                    editRequest={milestoneEditRequest}
                  />

                  <ProjectTasksSection
                    projectId={project.id}
                    projectOwnerId={project.ownerId}
                    projectStartDate={project.startDate}
                    projectEndDate={project.endDate}
                    isProjectOwnerPM={canManageMembers}
                    currentUserId={userId}
                    members={project.members ?? []}
                    milestones={milestoneOptions}
                    onTasksChanged={triggerMilestonesReload}
                    editRequest={taskEditRequest}
                  />
                </>
              }
              analytics={
                <>
                  {canManageMembers && (
                    <DelayAnalysisPanel
                      projectId={project.id}
                      refreshKey={delayRefreshKey}
                      onPageAction={handleSuggestionAction}
                    />
                  )}
                  <DelayAnalytics
                    projectId={project.id}
                    refreshKey={delayRefreshKey}
                  />
                </>
              }
              history={
                <DelayHistory
                  projectId={project.id}
                  refreshKey={delayRefreshKey}
                  canExport={isProjectManager}
                />
              }
              budget={
                // US08: only the owning PM sees the Budget & Expenses tab (§15 `budget`).
                // US09: detailed summary on top; "Print / Save as PDF" prints only it.
                showBudgetTab ? (
                  <>
                    {budgetSummaryError && (
                      <Message
                        tone="error"
                        className="print:hidden"
                        action={
                          <Button
                            variant="secondary"
                            size="compact"
                            onClick={() => void loadBudgetSummary()}
                          >
                            Try Again
                          </Button>
                        }
                      >
                        {budgetSummaryError}
                      </Message>
                    )}
                    {budgetSummary ? (
                      <ProjectSummaryDetailed
                        summary={budgetSummary}
                        projectStatus={project.status}
                        onRefresh={() => void loadBudgetSummary()}
                        isRefreshing={budgetSummaryLoading}
                      />
                    ) : (
                      !budgetSummaryError && (
                        <Card className="print:hidden">
                          <SkeletonBlock label="Loading budget summary…" lines={4} />
                        </Card>
                      )
                    )}
                    <div className="print:hidden">
                      <ProjectExpensesSection
                        projectId={project.id}
                        title="Budget & Expenses"
                        onChanged={() => void loadBudgetSummary()}
                      />
                    </div>
                  </>
                ) : undefined
              }
              insights={
                canViewAiInsights ? <AiInsights projectId={project.id} /> : undefined
              }
            />
          </Suspense>
        </div>

        <aside
          aria-label="Project details and team"
          className="min-w-0 space-y-4 print:hidden"
        >
          {/* US09: compact budget summary (contract 11.1), owning PM only; it replaces the Budget row below. */}
          {showBudgetSummary &&
            (budgetSummary ? (
              <ProjectSummaryCompact
                summary={budgetSummary}
                onViewDetails={() => {
                  router.replace('?tab=budget', { scroll: false });
                  // On mobile the side column sits below the tabs: bring them into view.
                  document
                    .getElementById('project-tab-budget')
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
              />
            ) : (
              <Card>
                <CardHeader title="Budget & Summary" />
                {budgetSummaryError ? (
                  <Message
                    tone="error"
                    action={
                      <Button
                        variant="secondary"
                        size="compact"
                        onClick={() => void loadBudgetSummary()}
                      >
                        Try Again
                      </Button>
                    }
                  >
                    {budgetSummaryError}
                  </Message>
                ) : (
                  <SkeletonBlock label="Loading budget summary…" />
                )}
              </Card>
            ))}

          <Card>
            <CardHeader title="Project Details" />
            <dl className="divide-y divide-divider text-sm">
              <div className="flex items-start justify-between gap-3 py-3 first:pt-0">
                <dt className="text-muted">Start Date</dt>
                <dd className="text-right font-mono tabular-nums text-ink">
                  {formatDate(project.startDate, 'N/A')}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3 py-3 first:pt-0">
                <dt className="text-muted">End Date</dt>
                <dd className="text-right font-mono tabular-nums text-ink">
                  {formatDate(project.endDate, 'N/A')}
                </dd>
              </div>
              {showBudgetCard && project.budget !== undefined && (
                <div className="flex items-start justify-between gap-3 py-3 first:pt-0">
                  <dt className="text-muted">Budget</dt>
                  <dd className="text-right font-mono tabular-nums text-ink">
                    {formatCurrency(project.budget)}
                  </dd>
                </div>
              )}
              {isProjectManager && (
                <>
                  <div className="flex items-start justify-between gap-3 py-3 first:pt-0">
                    <dt className="text-muted">Assigned Equipment</dt>
                    <dd className="min-w-0 flex-1 text-right font-mono tabular-nums text-ink">
                      {equipmentCostLoading
                        ? loadingValue
                        : formatUnits(assignedEquipmentQuantity)}
                    </dd>
                  </div>

                  <div className="flex items-start justify-between gap-3 py-3 first:pt-0">
                    <dt className="text-muted">Equipment Cost</dt>
                    <dd className="min-w-0 flex-1 text-right font-mono font-semibold tabular-nums text-ink">
                      {equipmentCostLoading
                        ? loadingValue
                        : equipmentCostError
                          ? 'Unavailable'
                          : formatCurrency(equipmentCost ?? 0)}
                    </dd>
                  </div>
                </>
              )}
            </dl>
            {isProjectManager && equipmentCostError && (
              <p className="mt-2 text-xs text-danger-text">{equipmentCostError}</p>
            )}
          </Card>

          {isProjectManager && (
            <Card
              id="team-members-panel"
              tabIndex={-1}
              aria-label="Team members"
            >
              <CardHeader
                title="Team Members"
                actions={
                  <span className="font-mono text-sm tabular-nums text-muted">
                    {project.members.length}
                  </span>
                }
              />

              {canManageMembers && (
                <form
                  onSubmit={handleAssignMember}
                  className="mb-6 space-y-4 border-b border-divider pb-6"
                >
                  <Field label="Select User" htmlFor="team-assign-user" required>
                    <Select
                      id="team-assign-user"
                      value={selectedUserId}
                      onChange={(e) => setSelectedUserId(e.target.value)}
                      required
                    >
                      <option value="">Choose a user</option>
                      {unassignedUsers.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.systemRole})
                        </option>
                      ))}
                    </Select>
                  </Field>

                  <Field label="Assign Role" htmlFor="team-assign-role">
                    <Select
                      id="team-assign-role"
                      value={selectedRole}
                      onChange={(e) =>
                        setSelectedRole(e.target.value as ProjectRole)
                      }
                    >
                      <option value="Owner">Owner</option>
                      <option value="Member">Member</option>
                      <option value="Contributor">Contributor</option>
                    </Select>
                  </Field>

                  <Button
                    type="submit"
                    className="w-full"
                    loading={isAssigning}
                    disabled={!selectedUserId}
                  >
                    {isAssigning ? 'Assigning…' : 'Assign to Project'}
                  </Button>
                </form>
              )}

              {memberError && (
                <Message tone="error" className="mb-4">
                  {memberError}
                </Message>
              )}

              {canManageMembers &&
                availableUsers.length === 0 &&
                !memberError && (
                  <p className="mb-4 text-sm text-muted">
                    No active workers are available to assign.
                  </p>
                )}

              {project.members.length === 0 ? (
                <EmptyState
                  title="No Team Members Yet"
                  description="No team members are assigned to this project yet."
                />
              ) : (
                <ul className="divide-y divide-divider">
                  {project.members.map((member) => {
                    const isProjectOwner = member.userId === project.ownerId;
                    return (
                      <li
                        key={member.userId}
                        className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                      >
                        <div className="flex min-w-0 items-start gap-3">
                          <Avatar name={member.name} size="sm" />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-ink">
                              {member.name}
                            </p>
                            <p className="truncate text-xs text-muted">
                              {member.email}
                            </p>
                            <Badge tone={ROLE_TONE} className="mt-2">
                              {member.projectRole}
                            </Badge>
                          </div>
                        </div>
                        {isProjectOwner ? (
                          <span className="shrink-0 text-xs text-muted">
                            Project Owner
                          </span>
                        ) : canManageMembers ? (
                          <Button
                            variant="danger-soft"
                            size="compact"
                            onClick={() =>
                              void handleRemoveMember(member.userId)
                            }
                            loading={removingMemberId === member.userId}
                            disabled={removingMemberId !== null}
                          >
                            {removingMemberId === member.userId
                              ? 'Removing…'
                              : 'Remove'}
                          </Button>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          )}

          {canManageMembers && (
            <Card>
              <CardHeader
                title="Delays"
              />
              <LogDelayForm
                projectId={project.id}
                milestones={milestoneOptions}
                onSuccess={handleDelayLogged}
                openRequest={logDelayRequest}
              />
            </Card>
          )}
        </aside>
      </div>
    </main>
  );
}
