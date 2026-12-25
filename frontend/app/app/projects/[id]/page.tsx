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
import { canViewBudgetSummary, canViewBudgetTab } from '@/lib/project-tabs';
import { getProjectBudgetSummary } from '@/services/budgetService';
import { useSession } from '@/components/session-provider';
import ProjectMilestonesSection from '@/components/milestones/project-milestones-section';
import ProjectTasksSection from '@/components/tasks/project-tasks-section';
import ProjectTabs from '@/components/projects/project-tabs';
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
      <div className="p-8 text-center text-slate-500">
        <p role="alert">You do not have access to this project.</p>
        <Link
          href="/dashboard"
          className="text-brand-navy underline mt-2 inline-block"
        >
          Back to Dashboard
        </Link>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="p-8 text-center text-slate-500">
        Loading project details...
      </div>
    );
  }

  if (!project) {
    return (
      <div className="p-8 text-center text-slate-500">
        <p role={errorMessage ? 'alert' : undefined}>
          {errorMessage ?? 'Project not found.'}
        </p>
        <Link
          href={isProjectManager ? '/projects' : '/dashboard'}
          className="text-brand-navy underline mt-2 inline-block"
        >
          {isProjectManager ? 'Back to Projects' : 'Back to Dashboard'}
        </Link>
      </div>
    );
  }

  const showBudgetTab = canViewBudgetTab(user, project);
  // Owning PM sees the US09 summary card instead of the plain Budget row.
  const showBudgetSummary = summaryAllowed;
  const showBudgetCard =
    isProjectManager && !showBudgetSummary && project.budget !== undefined;

  return (
    <div className="mx-auto min-h-screen max-w-7xl bg-canvas p-6 font-sans md:p-8 print:min-h-0 print:bg-white print:p-0">
      <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-start md:justify-between print:hidden">
        <div>
          <span className="text-xs font-mono px-3 py-1 bg-blue-100 text-blue-800 rounded-full font-medium">
            {project.status}
          </span>
          <h1 className="text-3xl font-light text-slate-900 mt-2">
            {project.name}
          </h1>
          <p className="text-sm font-mono text-slate-500 mt-1">
            {project.description}
          </p>
        </div>
        <div className="flex items-center gap-4 shrink-0">
          {canManageMembers && (
            <Link
              href={`/projects/${project.id}/edit`}
              className="px-4 py-2 rounded-lg bg-brand-navy hover:bg-brand-navy-raised text-white text-xs font-semibold transition"
            >
              Edit Project
            </Link>
          )}
          <Link
            href={isProjectManager ? '/projects' : '/dashboard'}
            className="text-sm font-mono text-slate-600 hover:underline"
          >
            &larr; {isProjectManager ? 'Back to Projects' : 'Back to Dashboard'}
          </Link>
        </div>
      </div>

      {notification && (
        <div
          className="mb-6 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-medium print:hidden"
          role="status"
          aria-live="polite"
        >
          {notification}
        </div>
      )}

      {delayNotice && (
        <div
          className="mb-6 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-medium print:hidden"
          role="status"
          aria-live="polite"
        >
          {delayNotice}
        </div>
      )}

      {isProjectManager && !canManageMembers && (
        <div
          className="mb-6 p-4 rounded-xl bg-white border border-slate-200 text-slate-600 text-sm print:hidden"
          role="note"
        >
          This project is read-only for you. Only the project owner can change
          its team.
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start print:block">
<div className="min-w-0">
  <Suspense fallback={null}>
    <ProjectTabs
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
              <div
                role="alert"
                className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 print:hidden"
              >
                <span>{budgetSummaryError}</span>
                <button
                  type="button"
                  onClick={() => void loadBudgetSummary()}
                  className="rounded-lg border border-red-200 bg-white px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
                >
                  Retry
                </button>
              </div>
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
                <p className="text-sm text-slate-500 print:hidden">
                  Loading budget summary...
                </p>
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
          className="min-w-0 space-y-6 print:hidden"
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
              <section className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-500 shadow-sm">
                <h2 className="mb-2 text-sm font-semibold text-slate-900">
                  Budget &amp; Summary
                </h2>
                {budgetSummaryError ? (
                  <div className="space-y-2" role="alert">
                    <p className="text-red-700">{budgetSummaryError}</p>
                    <button
                      type="button"
                      onClick={() => void loadBudgetSummary()}
                      className="rounded-lg border border-slate-200 px-3 py-1 font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Retry
                    </button>
                  </div>
                ) : (
                  <p>Loading budget summary...</p>
                )}
              </section>
            ))}
          <section className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900 mb-4">
              Project Details
            </h2>
            <dl className="space-y-3 text-sm">
              <div className="flex items-start justify-between gap-3">
                <dt className="text-slate-500">Start date</dt>
                <dd className="font-medium text-slate-800 text-right">
                  {project.startDate || 'N/A'}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-slate-500">End date</dt>
                <dd className="font-medium text-slate-800 text-right">
                  {project.endDate || 'N/A'}
                </dd>
              </div>
              {showBudgetCard && project.budget !== undefined && (
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-slate-500">Budget</dt>
                  <dd className="font-medium text-slate-800 text-right">
                    {formatCurrency(project.budget)}
                  </dd>
                </div>
              )}
              {isProjectManager && (
  <>
    <div className="flex items-start justify-between gap-3">
      <dt className="text-slate-500">Assigned Equipment</dt>
      <dd className="font-medium text-slate-800 text-right">
        {equipmentCostLoading
          ? 'Loading...'
          : formatUnits(assignedEquipmentQuantity)}
      </dd>
    </div>

    <div className="flex items-start justify-between gap-3">
      <dt className="text-slate-500">Equipment Cost</dt>
      <dd className="font-semibold text-slate-900 text-right">
        {equipmentCostLoading
          ? 'Loading...'
          : equipmentCostError
            ? 'Unavailable'
            : formatCurrency(equipmentCost ?? 0)}
      </dd>
    </div>

    {equipmentCostError && (
      <p className="text-xs text-red-600">
        {equipmentCostError}
      </p>
    )}
  </>
)}
            </dl>
          </section>

          {isProjectManager && (
            <section
              id="team-members-panel"
              tabIndex={-1}
              aria-label="Team members"
              className="bg-white p-6 rounded-2xl border border-slate-200"
            >
              <div className="mb-4 flex items-center justify-between gap-2">
                <h2 className="text-lg font-semibold text-slate-900">
                  Team members
                </h2>
                <span className="text-xs text-slate-500">
                  {project.members.length}
                </span>
              </div>

              {canManageMembers && (
                <form
                  onSubmit={handleAssignMember}
                  className="space-y-3 rounded-xl bg-slate-50 p-3 mb-4"
                >
                  <div>
                    <label className="block text-xs font-mono font-semibold uppercase text-slate-700 mb-1">
                      Select User
                    </label>
                    <select
                      value={selectedUserId}
                      onChange={(e) => setSelectedUserId(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-900 text-sm"
                      required
                    >
                      <option value="">-- Choose User --</option>
                      {unassignedUsers.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.systemRole})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-mono font-semibold uppercase text-slate-700 mb-1">
                      Assign Role
                    </label>
                    <select
                      value={selectedRole}
                      onChange={(e) =>
                        setSelectedRole(e.target.value as ProjectRole)
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-900 text-sm"
                    >
                      <option value="Owner">Owner</option>
                      <option value="Member">Member</option>
                      <option value="Contributor">Contributor</option>
                    </select>
                  </div>

                  <button
                    type="submit"
                    disabled={isAssigning || !selectedUserId}
                    className="w-full px-5 py-2 rounded-lg bg-brand-navy hover:bg-brand-navy-raised text-white font-medium text-sm transition disabled:opacity-60"
                  >
                    {isAssigning ? 'Assigning…' : 'Assign to Project'}
                  </button>
                </form>
              )}

              {memberError && (
                <p
                  className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
                  role="alert"
                >
                  {memberError}
                </p>
              )}

              {canManageMembers &&
                availableUsers.length === 0 &&
                !memberError && (
                  <p className="mb-4 text-sm text-slate-500">
                    No active workers are available to assign.
                  </p>
                )}

              {project.members.length === 0 ? (
                <p className="text-sm text-slate-500 italic py-4">
                  No team members assigned to this project yet.
                </p>
              ) : (
                <ul className="space-y-3">
                  {project.members.map((member) => {
                    const isProjectOwner = member.userId === project.ownerId;
                    return (
                      <li
                        key={member.userId}
                        className="flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-800">
                            {member.name}
                          </p>
                          <p className="truncate text-xs text-slate-500">
                            {member.email}
                          </p>
                          <span className="mt-1 inline-block text-xs font-mono px-2 py-0.5 bg-slate-100 text-slate-700 rounded-md">
                            {member.projectRole}
                          </span>
                        </div>
                        {isProjectOwner ? (
                          <span className="shrink-0 text-xs text-slate-400">
                            Project owner
                          </span>
                        ) : canManageMembers ? (
                          <button
                            type="button"
                            onClick={() =>
                              void handleRemoveMember(member.userId)
                            }
                            disabled={removingMemberId !== null}
                            className="shrink-0 text-xs text-red-600 hover:underline disabled:opacity-50"
                          >
                            {removingMemberId === member.userId
                              ? 'Removing…'
                              : 'Remove'}
                          </button>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}

          {canManageMembers && (
            <section className="bg-white p-6 rounded-2xl border border-slate-200">
              <h2 className="text-lg font-semibold text-slate-900">Delays</h2>
              <p className="mt-1 mb-4 text-sm text-slate-500">
                Record why a task or milestone slipped.
              </p>
              <LogDelayForm
                projectId={project.id}
                milestones={milestoneOptions}
                onSuccess={handleDelayLogged}
                openRequest={logDelayRequest}
              />
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
