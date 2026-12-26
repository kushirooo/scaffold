'use client';

import React, { useState } from 'react';
import type { ProjectMember } from '@/types/project';
import {
  CreateTaskInput,
  MilestoneOption,
  Task,
  TaskPriority,
  TASK_PRIORITY_LABELS,
  TASK_PRIORITY_ORDER,
} from '@/types/task';
import { createTask, updateTask } from '@/services/taskService';
import { Button, Dialog, Field, Input, Message, Select, Textarea } from '@/components/ui';
import {
  buildCreateTaskPayload,
  buildUpdateTaskPayload,
  getEarliestDueDate,
  getProjectDateBoundary,
  getTodayKualaLumpur,
  isDateBeforeToday,
  TaskFormValues,
} from '@/lib/tasks';

export interface TaskFormDialogProps {
  projectId: string;
  projectOwnerId: string;
  projectStartDate: string;
  projectEndDate: string;
  members: ProjectMember[];
  milestones?: MilestoneOption[];
  /** `null` creates a task. A task edits it. */
  editingTask: Task | null;
  onClose: () => void;
  /** Called after a successful save. The parent closes the dialog. */
  onSaved: (message: string) => void;
}

export default function TaskFormDialog({
  projectId,
  projectOwnerId,
  projectStartDate,
  projectEndDate,
  members,
  milestones = [],
  editingTask,
  onClose,
  onSaved,
}: TaskFormDialogProps) {
  const assignableMembers = members.filter(
    (member) => member.userId !== projectOwnerId,
  );

  const [formValues, setFormValues] = useState<TaskFormValues>({
    title: editingTask?.title ?? '',
    description: editingTask?.description ?? '',
    dueDate: editingTask?.dueDate ?? '',
    priority: editingTask?.priority ?? 'MEDIUM',
    assigneeId: editingTask?.assigneeId ?? assignableMembers[0]?.userId ?? '',
    milestoneId: editingTask?.milestoneId ?? '',
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const today = getTodayKualaLumpur();
  const earliestDueDate = getEarliestDueDate(today, projectStartDate);
  const storedDueDateInside =
    !editingTask ||
    getProjectDateBoundary(
      editingTask.dueDate,
      projectStartDate,
      projectEndDate,
    ) === null;

  const dueDateMin = !editingTask
    ? earliestDueDate
    : storedDueDateInside
      ? projectStartDate
      : undefined;
  const dueDateMax = !editingTask
    ? projectEndDate
    : storedDueDateInside
      ? projectEndDate
      : undefined;

  const close = () => {
    if (submitting) return;
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    setFormError(null);
    const trimmedTitle = formValues.title.trim();

    if (!trimmedTitle) {
      setFormError('Title is required.');
      return;
    }
    if (trimmedTitle.length > 200) {
      setFormError('Title must be 200 characters or fewer.');
      return;
    }
    if (formValues.description.trim().length > 2000) {
      setFormError('Description must be 2000 characters or fewer.');
      return;
    }
    if (!formValues.dueDate) {
      setFormError('Enter a valid due date.');
      return;
    }
    if (!formValues.assigneeId) {
      setFormError('Select an assignee from the project team.');
      return;
    }

    const dueDateChanged =
      !editingTask || formValues.dueDate !== editingTask.dueDate;
    if (dueDateChanged) {
      if (isDateBeforeToday(formValues.dueDate)) {
        setFormError('Due date cannot be in the past.');
        return;
      }
      const boundary = getProjectDateBoundary(
        formValues.dueDate,
        projectStartDate,
        projectEndDate,
      );
      if (boundary === 'BEFORE_START') {
        setFormError('Due date cannot be before the project start date.');
        return;
      }
      if (boundary === 'AFTER_END') {
        setFormError('Due date cannot be after the project end date.');
        return;
      }
    }

    setSubmitting(true);

    try {
      if (!editingTask) {
        const payload: CreateTaskInput = buildCreateTaskPayload(formValues);
        const res = await createTask(projectId, payload);
        onSaved(res.message);
        return;
      }

      const diff = buildUpdateTaskPayload(editingTask, formValues);
      if (Object.keys(diff).length === 0) {
        onClose();
        return;
      }

      const res = await updateTask(editingTask.id, diff);
      onSaved(res.message);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save task.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open
      onClose={close}
      title={editingTask ? 'Edit Task' : 'New Task'}
      titleId="task-modal-title"
      size="md"
      closeDisabled={submitting}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {formError && <Message tone="error">{formError}</Message>}

        {editingTask && !storedDueDateInside && (
          <Message tone="warning" role="status">
            This task is outside the current project dates. Choose a due date
            inside the project dates to save a new date.
          </Message>
        )}

        <Field label="Title" htmlFor="task-title" required>
          <Input
            id="task-title"
            type="text"
            maxLength={200}
            required
            value={formValues.title}
            onChange={(e) =>
              setFormValues((v) => ({ ...v, title: e.target.value }))
            }
            placeholder="e.g. Pour foundation slab"
          />
        </Field>

        <Field label="Description" htmlFor="task-description">
          <Textarea
            id="task-description"
            rows={3}
            maxLength={2000}
            value={formValues.description}
            onChange={(e) =>
              setFormValues((v) => ({ ...v, description: e.target.value }))
            }
            placeholder="Optional scope or technical notes"
          />
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Due Date" htmlFor="task-due-date" required>
            <Input
              id="task-due-date"
              type="date"
              required
              min={dueDateMin}
              max={dueDateMax}
              value={formValues.dueDate}
              onChange={(e) =>
                setFormValues((v) => ({ ...v, dueDate: e.target.value }))
              }
            />
          </Field>

          <Field label="Priority" htmlFor="task-priority" required>
            <Select
              id="task-priority"
              required
              value={formValues.priority}
              onChange={(e) =>
                setFormValues((v) => ({
                  ...v,
                  priority: e.target.value as TaskPriority,
                }))
              }
            >
              {TASK_PRIORITY_ORDER.map((priority) => (
                <option key={priority} value={priority}>
                  {TASK_PRIORITY_LABELS[priority]}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <Field label="Assignee" htmlFor="task-assignee" required>
          <Select
            id="task-assignee"
            required
            value={formValues.assigneeId}
            onChange={(e) =>
              setFormValues((v) => ({ ...v, assigneeId: e.target.value }))
            }
          >
            <option value="">Select a project member</option>
            {!assignableMembers.some(
              (m) => m.userId === formValues.assigneeId,
            ) &&
              formValues.assigneeId && (
                <option value={formValues.assigneeId} disabled>
                  Former member
                </option>
              )}
            {assignableMembers.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.name} ({m.projectRole})
              </option>
            ))}
          </Select>
        </Field>

        {milestones.length > 0 && (
          <Field label="Milestone" htmlFor="task-milestone">
            <Select
              id="task-milestone"
              value={formValues.milestoneId}
              onChange={(e) =>
                setFormValues((v) => ({ ...v, milestoneId: e.target.value }))
              }
            >
              <option value="">No milestone</option>
              {milestones.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </Select>
          </Field>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
          <Button variant="secondary" onClick={close} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting}>
            {submitting
              ? 'Saving…'
              : editingTask
                ? 'Save Changes'
                : 'Create Task'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
