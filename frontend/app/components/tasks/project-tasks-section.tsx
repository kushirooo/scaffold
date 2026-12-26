'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ProjectMember } from '@/types/project';
import { Plus } from 'lucide-react';
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  ListPanel,
  Message,
  Select,
  SkeletonRows,
  buttonClasses,
  tableClasses,
} from '@/components/ui';
import { cx } from '@/lib/cx';
import { formatDate } from '@/lib/format';
import { TASK_PRIORITY_TONE, TASK_STATUS_TONE, TONE_TEXT } from '@/lib/tones';
import {
  MilestoneOption,
  Task,
  TaskStatus,
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  TASK_STATUS_ORDER,
} from '@/types/task';
import {
  deleteTask,
  fetchProjectTasks,
  updateTaskStatus,
} from '@/services/taskService';
import {
  getNextStatusActionLabel,
  getNextTaskStatus,
} from '@/lib/tasks';
import TaskFormDialog from './task-form-dialog';

interface ProjectTasksSectionProps {
  projectId: string;
  projectOwnerId: string;
  /** Project start date, `YYYY-MM-DD`. */
  projectStartDate: string;
  /** Project end date, `YYYY-MM-DD`. */
  projectEndDate: string;
  isProjectOwnerPM: boolean;
  currentUserId?: string;
  members: ProjectMember[];
  milestones?: MilestoneOption[];
  onTasksChanged?: () => void;
  /** Opens the edit dialog from outside (US11 suggestions); a new `id` opens it again. */
  editRequest?: { id: number; taskId: string } | null;
}

export default function ProjectTasksSection({
  projectId,
  projectOwnerId,
  projectStartDate,
  projectEndDate,
  isProjectOwnerPM,
  currentUserId,
  members,
  milestones = [],
  onTasksChanged,
  editRequest = null,
}: ProjectTasksSectionProps) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [statusFilter, setStatusFilter] = useState<TaskStatus | 'ALL'>('ALL');
  // The filter that the loaded `tasks` list was fetched with.
  const [loadedFilter, setLoadedFilter] = useState<TaskStatus | 'ALL' | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState<number>(0);

  // Create/Edit dialog and delete confirmation state.
  const [modalState, setModalState] = useState<{ task: Task | null } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Task | null>(null);
  const [deleting, setDeleting] = useState<boolean>(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [updatingStatusTaskId, setUpdatingStatusTaskId] = useState<string | null>(null);

  const assignableMembers = members.filter(
    (member) => member.userId !== projectOwnerId,
  );

  const triggerReload = useCallback(() => {
    setLoading(true);
    setLoadError(null);
    setReloadTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;

    const filterParam = statusFilter === 'ALL' ? undefined : statusFilter;
    fetchProjectTasks(projectId, filterParam)
      .then((list) => {
        if (!cancelled) {
          setTasks(list);
          setLoadedFilter(statusFilter);
          setLoadError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Unable to load project tasks.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [projectId, statusFilter, reloadTick]);

  const openCreateModal = () => {
    if (assignableMembers.length === 0) return;
    setModalState({ task: null });
  };

  const openEditModal = (task: Task) => {
    if (task.status === 'COMPLETED') return;
    setModalState({ task });
  };

  const closeModal = () => {
    setModalState(null);
  };

  // Handle an outside edit request, adjusting state while rendering. It needs the
  // unfiltered list, so a status filter is cleared first and the request waits.
  const [handledRequestId, setHandledRequestId] = useState<number | null>(null);
  if (
    editRequest &&
    editRequest.id !== handledRequestId &&
    isProjectOwnerPM &&
    !loading &&
    !loadError
  ) {
    if (statusFilter !== 'ALL') {
      setStatusFilter('ALL');
    } else if (loadedFilter === 'ALL') {
      setHandledRequestId(editRequest.id);
      const requested = tasks.find((task) => task.id === editRequest.taskId);
      if (!requested) {
        setActionError('That task is no longer in this project.');
      } else if (requested.status === 'COMPLETED') {
        setActionError('That task is already completed, so it cannot be edited.');
      } else {
        setActionError(null);
        openEditModal(requested);
      }
    }
  }

  const handleSaved = (message: string) => {
    setFeedbackMessage(message);
    setActionError(null);
    setModalState(null);
    triggerReload();
    onTasksChanged?.();
  };

  const openDeleteModal = (task: Task) => {
    if (task.status === 'COMPLETED') return;
    setDeleteError(null);
    setDeleteTarget(task);
  };

  const closeDeleteModal = () => {
    if (deleting) return;
    setDeleteTarget(null);
    setDeleteError(null);
  };

  const handleDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError(null);

    try {
      const res = await deleteTask(deleteTarget.id);
      setFeedbackMessage(res.message);
      setDeleteTarget(null);
      setActionError(null);
      triggerReload();
      onTasksChanged?.();
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'Unable to delete task.',
      );
    } finally {
      setDeleting(false);
    }
  };

  const handleAdvanceStatus = async (task: Task) => {
    const nextStatus = getNextTaskStatus(task.status);
    if (!nextStatus || updatingStatusTaskId) return;

    setUpdatingStatusTaskId(task.id);
    setActionError(null);
    setFeedbackMessage(null);

    try {
      const res = await updateTaskStatus(task.id, { status: nextStatus });
      setFeedbackMessage(res.message);
      triggerReload();
      onTasksChanged?.();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update task status.');
    } finally {
      setUpdatingStatusTaskId(null);
    }
  };

  const milestoneMap = new Map(milestones.map((m) => [m.id, m.name]));

  const canCreateTasks = isProjectOwnerPM && assignableMembers.length > 0;

  const countLine =
    loading || loadError
      ? 'Track task assignments, priorities, due dates and completion progress.'
      : `${tasks.length} ${statusFilter === 'ALL' ? '' : `${TASK_STATUS_LABELS[statusFilter].toLowerCase()} `}${
          tasks.length === 1 ? 'task' : 'tasks'
        }`;

  return (
    <ListPanel
      className="mt-4"
      title="Project Tasks"
      headingId="project-tasks-title"
      description={countLine}
      toolbar={
          <>
            <Select
              fieldSize="compact"
              wrapperClassName="w-44"
              value={statusFilter}
              onChange={(e) => {
                setLoading(true);
                setLoadError(null);
                setStatusFilter(e.target.value as TaskStatus | 'ALL');
              }}
              aria-label="Filter tasks by status"
            >
              <option value="ALL">All Statuses</option>
              {TASK_STATUS_ORDER.map((status) => (
                <option key={status} value={status}>
                  {TASK_STATUS_LABELS[status]}
                </option>
              ))}
            </Select>

            {isProjectOwnerPM && (
              <Button
                onClick={openCreateModal}
                disabled={assignableMembers.length === 0}
                title={
                  assignableMembers.length === 0
                    ? 'Assign at least one worker to this project before creating tasks.'
                    : undefined
                }
                icon={<Plus aria-hidden="true" />}
              >
                New Task
              </Button>
            )}
          </>
      }
    >
      <div className="space-y-4">
        {isProjectOwnerPM && assignableMembers.length === 0 && (
          <Message tone="warning" role="status">
            Add a worker to the project team above before assigning tasks.
          </Message>
        )}

        {feedbackMessage && (
          <Message tone="success">{feedbackMessage}</Message>
        )}

        {actionError && <Message tone="error">{actionError}</Message>}

        {loadError ? (
          <Message
            tone="error"
            action={
              <Button variant="secondary" size="compact" onClick={triggerReload}>
                Try Again
              </Button>
            }
          >
            {loadError}
          </Message>
        ) : loading ? (
          <SkeletonRows label="Loading project tasks…" rows={4} />
        ) : tasks.length === 0 ? (
          statusFilter === 'ALL' ? (
            <EmptyState
              title="No Tasks Yet"
              description="No tasks have been created for this project yet."
              action={
                canCreateTasks ? (
                  <Button onClick={openCreateModal} icon={<Plus aria-hidden="true" />}>
                    New Task
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <EmptyState
              title="No Matching Tasks"
              description={`No ${TASK_STATUS_LABELS[statusFilter].toLowerCase()} tasks found.`}
            />
          )
        ) : (
          <div className={tableClasses.bleed}>
            <table className={cx(tableClasses.table, 'min-w-[640px]')}>
              <thead>
                <tr className={tableClasses.headRow}>
                  <th scope="col" className={tableClasses.th}>Task</th>
                  <th scope="col" className={tableClasses.th}>Priority</th>
                  <th scope="col" className={tableClasses.th}>Due</th>
                  <th scope="col" className={tableClasses.th}>Status</th>
                  <th scope="col" className={cx(tableClasses.th, 'text-right')}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {tasks.map((task) => {
                  const isAssignee = Boolean(currentUserId && task.assigneeId === currentUserId);
                  const nextActionLabel = getNextStatusActionLabel(task.status);
                  const canAdvanceStatus = isAssignee && nextActionLabel !== null;
                  const canEditTask = isProjectOwnerPM && task.status !== 'COMPLETED';
                  const milestoneName = task.milestoneId ? milestoneMap.get(task.milestoneId) : null;

                  return (
                    <tr
                      key={task.id}
                      className={cx(tableClasses.row, task.isOverdue && 'bg-danger-box')}
                    >
                      <td className={cx(tableClasses.td, 'min-w-56')}>
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/projects/${projectId}/tasks/${task.id}`}
                            className="font-semibold text-ink underline-offset-2 hover:underline"
                          >
                            {task.title}
                          </Link>
                          {task.isOverdue && <Badge tone="danger">Overdue</Badge>}
                        </div>
                        {task.description && (
                          <p className="mt-1 line-clamp-2 text-xs text-muted">{task.description}</p>
                        )}
                        <p className="mt-1 text-xs text-muted">
                          <span className="sr-only">Assignee: </span>
                          <span className="font-medium text-body">{task.assigneeName}</span>
                          {milestoneName && (
                            <>
                              {' · '}Milestone: <span className="font-medium text-brand-navy">{milestoneName}</span>
                            </>
                          )}
                        </p>
                        {!task.assigneeIsMember && (
                          <p className={cx('mt-1 text-xs font-medium', TONE_TEXT.warning)} role="status">
                            Warning: Assignee is no longer a project member
                          </p>
                        )}
                      </td>

                      <td className={tableClasses.td}>
                        <Badge tone={TASK_PRIORITY_TONE[task.priority]}>
                          {TASK_PRIORITY_LABELS[task.priority]}
                        </Badge>
                      </td>

                      <td className={cx(tableClasses.td, 'whitespace-nowrap')}>
                        <span
                          className={cx(
                            'whitespace-nowrap font-mono tabular-nums',
                            task.isOverdue ? cx('font-semibold', TONE_TEXT.danger) : 'text-body',
                          )}
                        >
                          {formatDate(task.dueDate)}
                        </span>
                      </td>

                      <td className={tableClasses.td}>
                        <Badge tone={TASK_STATUS_TONE[task.status]}>
                          {TASK_STATUS_LABELS[task.status]}
                        </Badge>
                      </td>

                      <td className={cx(tableClasses.td, 'whitespace-nowrap text-right')}>
                        <div className="inline-flex items-center justify-end gap-2">
                          {canAdvanceStatus && (
                            <Button
                              size="compact"
                              onClick={() => void handleAdvanceStatus(task)}
                              disabled={updatingStatusTaskId !== null}
                              loading={updatingStatusTaskId === task.id}
                            >
                              {updatingStatusTaskId === task.id ? 'Updating…' : nextActionLabel}
                            </Button>
                          )}

                          {/* The task title already links to the detail page; managers get Edit/Delete here instead. */}
                          {!isProjectOwnerPM && (
                            <Link
                              href={`/projects/${projectId}/tasks/${task.id}`}
                              className={buttonClasses({ variant: 'secondary', size: 'compact' })}
                            >
                              View
                            </Link>
                          )}

                          {isProjectOwnerPM && (
                            <>
                              <Button
                                variant="secondary"
                                size="compact"
                                onClick={() => openEditModal(task)}
                                disabled={!canEditTask}
                                title={
                                  task.status === 'COMPLETED'
                                    ? 'Completed tasks cannot be edited.'
                                    : undefined
                                }
                              >
                                Edit
                              </Button>
                              <Button
                                variant="danger-soft"
                                size="compact"
                                onClick={() => openDeleteModal(task)}
                                disabled={task.status === 'COMPLETED'}
                                title={
                                  task.status === 'COMPLETED'
                                    ? 'Completed tasks cannot be deleted.'
                                    : undefined
                                }
                              >
                                Delete
                              </Button>
                            </>
                          )}

                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalState && isProjectOwnerPM && (
        <TaskFormDialog
          projectId={projectId}
          projectOwnerId={projectOwnerId}
          projectStartDate={projectStartDate}
          projectEndDate={projectEndDate}
          members={members}
          milestones={milestones}
          editingTask={modalState.task}
          onClose={closeModal}
          onSaved={handleSaved}
        />
      )}

      <Dialog
        open={Boolean(deleteTarget && isProjectOwnerPM)}
        onClose={closeDeleteModal}
        title="Delete Task"
        titleId="delete-task-title"
        size="sm"
        closeDisabled={deleting}
        footer={
          <>
            <Button variant="secondary" onClick={closeDeleteModal} disabled={deleting}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => void handleDelete()} loading={deleting}>
              {deleting ? 'Deleting…' : 'Delete Task'}
            </Button>
          </>
        }
      >
        {deleteTarget && (
          <div className="space-y-4">
            <p className="text-sm text-body">
              Delete <span className="font-semibold text-ink">{deleteTarget.title}</span>? This action
              cannot be undone.
            </p>
            {deleteError && <Message tone="error">{deleteError}</Message>}
          </div>
        )}
      </Dialog>
    </ListPanel>
  );
}
