'use client';

import Link from 'next/link';
import { Badge, Button, Card, CardHeader, EmptyState, Message } from '@/components/ui';
import { cx } from '@/lib/cx';
import { formatDate } from '@/lib/format';
import { TASK_STATUS_TONE, TONE_TEXT } from '@/lib/tones';
import { getDashboardTaskHref, nextTaskAction, type NextTaskActionStatus } from '@/lib/dashboard';
import { TASK_STATUS_LABELS } from '@/types/task';
import type { MyTasks, WorkerTaskItem } from '@/types/dashboard';
import { HealthBadge, PriorityBadge } from './badges';

interface WorkerTaskGroupsProps {
  myTasks: MyTasks | undefined;
  actingTaskId: string | null;
  actionError: string | null;
  onStatusChange: (task: WorkerTaskItem, status: NextTaskActionStatus) => void;
}

const EMPTY: WorkerTaskItem[] = [];

function TaskCard({
  task,
  actingTaskId,
  onStatusChange,
}: {
  task: WorkerTaskItem;
  actingTaskId: string | null;
  onStatusChange: WorkerTaskGroupsProps['onStatusChange'];
}) {
  const action = nextTaskAction(task);
  const busy = actingTaskId !== null;

  return (
    <article
      className={cx(
        // tileClasses() shape; overdue tasks swap in the danger box colours.
        'rounded-tile border p-4',
        task.isOverdue ? 'border-danger-edge bg-danger-box' : 'border-edge bg-surface',
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <Link
          href={getDashboardTaskHref(task)}
          className="min-w-0 text-sm font-semibold text-brand-navy underline-offset-2 hover:underline"
        >
          {task.title}
        </Link>
        <HealthBadge status={task.healthStatus} />
      </div>

      <p className="mt-1 truncate text-xs text-muted">{task.projectName}</p>

      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
        <span className={cx(task.isOverdue ? cx('font-semibold', TONE_TEXT.danger) : 'text-body')}>
          {task.isOverdue ? 'Overdue · ' : 'Due '}
          <span className="font-mono tabular-nums">{formatDate(task.dueDate)}</span>
        </span>
        <PriorityBadge priority={task.priority} />
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-edge pt-3">
        <Badge tone={TASK_STATUS_TONE[task.status]}>{TASK_STATUS_LABELS[task.status]}</Badge>
        {action ? (
          <Button
            size="compact"
            disabled={busy}
            loading={actingTaskId === task.id}
            onClick={() => onStatusChange(task, action.status)}
          >
            {actingTaskId === task.id ? 'Updating…' : action.label}
          </Button>
        ) : (
          <span className="text-xs text-muted">
            {task.completedAt ? (
              <>
                Completed <span className="font-mono">{formatDate(task.completedAt)}</span>
              </>
            ) : (
              'No action'
            )}
          </span>
        )}
      </div>
    </article>
  );
}

function TaskGroup({
  id,
  title,
  tasks,
  emptyTitle,
  emptyText,
  actingTaskId,
  onStatusChange,
}: {
  id: string;
  title: string;
  tasks: WorkerTaskItem[];
  emptyTitle: string;
  emptyText: string;
  actingTaskId: string | null;
  onStatusChange: WorkerTaskGroupsProps['onStatusChange'];
}) {
  return (
    <Card id={id} aria-labelledby={`${id}-heading`}>
      <CardHeader
        title={title}
        headingId={`${id}-heading`}
        actions={<Badge dot={false}>{tasks.length}</Badge>}
        className="items-center"
      />

      {tasks.length === 0 ? (
        <EmptyState title={emptyTitle} description={emptyText} />
      ) : (
        <div className="space-y-3">
          {tasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              actingTaskId={actingTaskId}
              onStatusChange={onStatusChange}
            />
          ))}
        </div>
      )}
    </Card>
  );
}

export default function WorkerTaskGroups({
  myTasks,
  actingTaskId,
  actionError,
  onStatusChange,
}: WorkerTaskGroupsProps) {
  const pending = myTasks?.PENDING ?? EMPTY;
  const inProgress = myTasks?.IN_PROGRESS ?? EMPTY;
  const completed = myTasks?.COMPLETED ?? EMPTY;

  return (
    <div className="space-y-4">
      {actionError && <Message tone="error">{actionError}</Message>}

      <div className="grid gap-4 lg:grid-cols-3">
        <TaskGroup
          id="worker-pending-section"
          title="Pending"
          tasks={pending}
          emptyTitle="No Pending Tasks"
          emptyText="New tasks assigned to you will appear here."
          actingTaskId={actingTaskId}
          onStatusChange={onStatusChange}
        />
        <TaskGroup
          id="worker-in-progress-section"
          title="In Progress"
          tasks={inProgress}
          emptyTitle="No Tasks in Progress"
          emptyText="Start a pending task to see it here."
          actingTaskId={actingTaskId}
          onStatusChange={onStatusChange}
        />
        <TaskGroup
          id="worker-completed-section"
          title="Completed"
          tasks={completed}
          emptyTitle="No Completed Tasks Yet"
          emptyText="Tasks you finish will appear here."
          actingTaskId={actingTaskId}
          onStatusChange={onStatusChange}
        />
      </div>
    </div>
  );
}
