'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from '@/components/session-provider';
import { Project } from '@/types/project';
import {
  Task,
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
} from '@/types/task';
import { fetchProject } from '@/services/projectService';
import {
  deleteTask,
  fetchTask,
  updateTaskStatus,
} from '@/services/taskService';
import {
  getNextStatusActionLabel,
  getNextTaskStatus,
} from '@/lib/tasks';
import TaskFormDialog from '@/components/tasks/task-form-dialog';
import {
  BackLink,
  Badge,
  Button,
  Card,
  CardHeader,
  Dialog,
  Message,
  PageHeader,
  SkeletonBlock,
  pageContainerClasses,
} from '@/components/ui';
import { cx } from '@/lib/cx';
import { formatDate, formatDateTime } from '@/lib/format';
import { TASK_PRIORITY_TONE, TASK_STATUS_TONE, TONE_TEXT } from '@/lib/tones';

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 border-b border-divider py-3 last:border-0 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-sm text-ink sm:text-right">{children}</dd>
    </div>
  );
}

export default function TaskDetailPage({
  params,
}: {
  params: Promise<{ id: string; taskId: string }>;
}) {
  const router = useRouter();
  const { user } = useSession();
  const [projectId, setProjectId] = useState<string>('');
  const [taskId, setTaskId] = useState<string>('');
  const [task, setTask] = useState<Task | null>(null);
  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState<boolean>(false);
  const [editing, setEditing] = useState<boolean>(false);
  const [deleteTarget, setDeleteTarget] = useState<Task | null>(null);
  const [deleting, setDeleting] = useState<boolean>(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const userId = user?.id;
  const isProjectManager = user?.role === 'PROJECT_MANAGER';
  const isProjectOwnerPM = Boolean(
    isProjectManager && userId && project && project.ownerId === userId,
  );
  const isAssignee = Boolean(userId && task && task.assigneeId === userId);
  const canManageTask =
    isProjectOwnerPM && task !== null && task.status !== 'COMPLETED';
  const nextStatus = task ? getNextTaskStatus(task.status) : null;
  const nextActionLabel = task ? getNextStatusActionLabel(task.status) : null;
  const canAdvanceStatus = isAssignee && nextStatus !== null;

  useEffect(() => {
    Promise.resolve(params).then((resolved) => {
      setProjectId(resolved.id);
      setTaskId(resolved.taskId);
    });
  }, [params]);

  const reloadTask = useCallback(async () => {
    if (!taskId) return;
    const current = await fetchTask(taskId);
    setTask(current);
  }, [taskId]);

  useEffect(() => {
    if (!taskId) return;

    let cancelled = false;

    fetchTask(taskId)
      .then((result) => {
        if (!cancelled) {
          setTask(result);
          setErrorMessage(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setTask(null);
          setErrorMessage(
            err instanceof Error ? err.message : 'Unable to load the task.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [taskId]);

  useEffect(() => {
    if (!projectId || !isProjectManager) return;
    let cancelled = false;

    fetchProject(projectId)
      .then((result) => {
        if (!cancelled) setProject(result);
      })
      .catch(() => {
        // The task access check owns the visible error.
      });

    return () => {
      cancelled = true;
    };
  }, [projectId, isProjectManager]);

  const handleAdvanceStatus = async () => {
    if (!task || !nextStatus || updatingStatus) return;
    setUpdatingStatus(true);
    setActionError(null);
    setFeedbackMessage(null);

    try {
      const res = await updateTaskStatus(task.id, { status: nextStatus });
      setTask(res.data.task);
      setFeedbackMessage(res.message);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to update task status.',
      );
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleSaved = async (message: string) => {
    setFeedbackMessage(message);
    setActionError(null);
    setEditing(false);
    try {
      await reloadTask();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to reload the task.',
      );
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError(null);

    try {
      await deleteTask(deleteTarget.id);
      router.push(`/projects/${projectId}`);
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'Unable to delete task.',
      );
    } finally {
      setDeleting(false);
    }
  };

  const closeDeleteDialog = () => {
    if (deleting) return;
    setDeleteTarget(null);
    setDeleteError(null);
  };

  if (loading) {
    return (
      <div className={pageContainerClasses}>
        <SkeletonBlock label="Loading task…" lines={2} className="mb-6 max-w-md" />
        <Card>
          <SkeletonBlock label="Loading task details…" lines={6} />
        </Card>
      </div>
    );
  }

  if (!task) {
    return (
      <div className={pageContainerClasses}>
        <PageHeader
          title="Task Not Found"
          back={
            <BackLink href={projectId ? `/projects/${projectId}` : '/dashboard'}>
              Back to Project
            </BackLink>
          }
        />
        <Message tone="error">{errorMessage ?? 'Task not found.'}</Message>
      </div>
    );
  }

  return (
    <div className={pageContainerClasses}>
      <PageHeader
        back={<BackLink href={`/projects/${projectId}`}>Back to Project</BackLink>}
        title={task.title}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            <Badge tone={TASK_STATUS_TONE[task.status]}>{TASK_STATUS_LABELS[task.status]}</Badge>
            <Badge tone={TASK_PRIORITY_TONE[task.priority]}>{TASK_PRIORITY_LABELS[task.priority]}</Badge>
            {task.isOverdue && <Badge tone="danger">Overdue</Badge>}
            <span>{task.projectName}</span>
          </span>
        }
        actions={
          canAdvanceStatus || canManageTask ? (
            <>
              {canManageTask && (
                <>
                  <Button variant="secondary" onClick={() => setEditing(true)}>
                    Edit Task
                  </Button>
                  <Button
                    variant="danger-soft"
                    onClick={() => {
                      setDeleteError(null);
                      setDeleteTarget(task);
                    }}
                  >
                    Delete Task
                  </Button>
                </>
              )}
              {canAdvanceStatus && nextActionLabel && (
                <Button onClick={() => void handleAdvanceStatus()} loading={updatingStatus}>
                  {updatingStatus ? 'Updating…' : nextActionLabel}
                </Button>
              )}
            </>
          ) : undefined
        }
      />

      <div className="space-y-6">
        {feedbackMessage && <Message tone="success">{feedbackMessage}</Message>}
        {actionError && <Message tone="error">{actionError}</Message>}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader title="Task Details" />
            <dl>
              <DetailRow label="Assignee">
                <span className="font-medium">{task.assigneeName}</span>
                {!task.assigneeIsMember && (
                  <span className={cx('mt-1 block text-xs font-medium', TONE_TEXT.warning)} role="status">
                    Warning: Assignee is no longer a project member
                  </span>
                )}
              </DetailRow>
              <DetailRow label="Due Date">
                <span
                  className={cx(
                    'font-mono tabular-nums',
                    task.isOverdue && cx('font-semibold', TONE_TEXT.danger),
                  )}
                >
                  {formatDate(task.dueDate)}
                </span>
              </DetailRow>
              <DetailRow label="Milestone">{task.milestoneName ?? 'No milestone'}</DetailRow>
              <DetailRow label="Completed">
                <span className="font-mono tabular-nums">{formatDateTime(task.completedAt)}</span>
              </DetailRow>
            </dl>

            <div className="mt-6 border-t border-divider pt-6">
              <h3 className="text-xs font-medium uppercase tracking-caps text-muted">Description</h3>
              <p className="mt-2 whitespace-pre-wrap text-sm text-body">
                {task.description?.trim() || 'No description.'}
              </p>
            </div>
          </Card>

          <Card>
            <CardHeader title="Record" />
            <dl>
              <DetailRow label="Created By">{task.createdByName}</DetailRow>
              <DetailRow label="Created">
                <span className="font-mono tabular-nums">{formatDateTime(task.createdAt)}</span>
              </DetailRow>
              <DetailRow label="Updated">
                <span className="font-mono tabular-nums">{formatDateTime(task.updatedAt)}</span>
              </DetailRow>
            </dl>
          </Card>
        </div>
      </div>

      {editing && project && canManageTask && (
        <TaskFormDialog
          projectId={projectId}
          projectOwnerId={project.ownerId}
          projectStartDate={project.startDate}
          projectEndDate={project.endDate}
          members={project.members ?? []}
          milestones={[]}
          editingTask={task}
          onClose={() => setEditing(false)}
          onSaved={handleSaved}
        />
      )}

      <Dialog
        open={deleteTarget !== null}
        onClose={closeDeleteDialog}
        title="Delete Task"
        titleId="delete-task-title"
        size="sm"
        closeDisabled={deleting}
        footer={
          <>
            <Button variant="secondary" onClick={closeDeleteDialog} disabled={deleting}>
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
    </div>
  );
}
