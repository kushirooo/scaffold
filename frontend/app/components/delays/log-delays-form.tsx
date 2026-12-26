'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';

import { createProjectDelay } from '@/services/delayService';
import { fetchProjectTasks } from '@/services/taskService';
import { useModalA11y } from '@/hooks/use-modal-a11y';
import { DELAY_CATEGORY_LABELS, DELAY_CATEGORY_ORDER } from '@/lib/delays';
import type { DelayCategory, DelayTargetType } from '@/types/delay';
import { Plus } from 'lucide-react';
import {
  Button,
  DialogCloseButton,
  Field,
  FieldError,
  FieldHint,
  Label,
  Message,
  Select,
  Textarea,
  dialogClasses,
} from '@/components/ui';

interface DelayTaskOption {
  id: string;
  title: string;
}

interface DelayMilestoneOption {
  id: string;
  name: string;
}

interface LogDelayFormProps {
  projectId: string;
  milestones: DelayMilestoneOption[];
  onSuccess?: (message: string) => void;
  /**
   * Opens the dialog from outside (US11 suggestions). A new `id` opens it
   * again; `target` pre-selects a task or milestone, null leaves the default.
   */
  openRequest?: {
    id: number;
    target: { targetType: DelayTargetType; targetId: string } | null;
  } | null;
}

export default function LogDelayForm({
  projectId,
  milestones,
  onSuccess,
  openRequest = null,
}: LogDelayFormProps) {
  const dialogRef = useRef<HTMLDivElement>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [targetType, setTargetType] = useState<DelayTargetType>('TASK');

  const [targetId, setTargetId] = useState('');
  // True when an outside request chose the target (US11 suggestions).
  const [targetFromRequest, setTargetFromRequest] = useState(false);
  const [category, setCategory] = useState<DelayCategory>('RESOURCE_SHORTAGE');

  const [explanation, setExplanation] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [tasks, setTasks] = useState<DelayTaskOption[]>([]);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const tasksLoading = isOpen && loadedFor !== projectId;

  // Get the available targets based on the selected type.
  const availableTargets = useMemo(() => {
    if (targetType === 'TASK') {
      return tasks.map((task) => ({
        id: task.id,
        label: task.title,
      }));
    }

    return milestones.map((milestone) => ({
      id: milestone.id,
      label: milestone.name,
    }));
  }, [targetType, tasks, milestones]);

  // Use the first available target when no valid target is selected. A target that an
  // outside request chose is never swapped for another one: nothing is selected instead.
  const targetInList = availableTargets.some((target) => target.id === targetId);
  const selectedTargetId = targetInList
    ? targetId
    : targetFromRequest
      ? ''
      : (availableTargets[0]?.id ?? '');
  const requestedTargetMissing =
    targetFromRequest &&
    !targetInList &&
    !(tasksLoading && targetType === 'TASK');

  // Load the project's tasks only while the dialog is open.
  useEffect(() => {
    if (!isOpen || !projectId) return;
    let cancelled = false;

    fetchProjectTasks(projectId)
      .then((list) => {
        if (!cancelled)
          setTasks(list.map((t) => ({ id: t.id, title: t.title })));
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : 'Unable to load project tasks.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadedFor(projectId);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, projectId]);

  const closeDialog = () => {
    if (isSubmitting) return;
    setIsOpen(false);
  };

  useModalA11y(isOpen, dialogRef, closeDialog);

  const openDialog = (
    initialTarget: { targetType: DelayTargetType; targetId: string } | null = null,
  ) => {
    setLoadedFor(null);
    setErrorMessage('');
    setTargetType(initialTarget?.targetType ?? 'TASK');
    setTargetId(initialTarget?.targetId ?? '');
    setTargetFromRequest(initialTarget !== null);
    setCategory('RESOURCE_SHORTAGE');
    setExplanation('');
    setIsOpen(true);
  };

  // Open once per outside request, adjusting state while rendering.
  const [handledRequestId, setHandledRequestId] = useState<number | null>(null);
  if (openRequest && openRequest.id !== handledRequestId) {
    setHandledRequestId(openRequest.id);
    openDialog(openRequest.target);
  }

  const handleTargetTypeChange = (value: DelayTargetType) => {
    setTargetType(value);

    setTargetId('');
    setTargetFromRequest(false);
    setErrorMessage('');
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage('');

    if (!projectId) {
      setErrorMessage('Project information is missing.');
      return;
    }

    if (!selectedTargetId) {
      setErrorMessage(`Please select a ${targetType.toLowerCase()}.`);
      return;
    }

    const trimmedExplanation = explanation.trim();

    if (trimmedExplanation.length > 500) {
      setErrorMessage('Explanation must be 500 characters or fewer.');
      return;
    }

    setIsSubmitting(true);

    try {
      const result = await createProjectDelay(projectId, {
        targetType,
        targetId: selectedTargetId,
        category,
        ...(trimmedExplanation ? { explanation: trimmedExplanation } : {}),
      });

      setIsOpen(false);
      setExplanation('');

      // Let the parent show the message and refresh delay data.
      onSuccess?.(result.message);
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Unable to log the delay. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const targetNoun = targetType === 'TASK' ? 'task' : 'milestone';
  const noTargets =
    availableTargets.length === 0 && !(tasksLoading && targetType === 'TASK');
  const targetHelpId = requestedTargetMissing
    ? 'delay-target-error'
    : noTargets
      ? 'delay-target-hint'
      : undefined;

  return (
    <>
      {/* US17-F1: Open the log delay form */}
      <Button
        onClick={() => openDialog()}
        icon={<Plus aria-hidden="true" />}
        className="w-full"
      >
        New Delay Record
      </Button>

      {isOpen && (
        <div
          className={dialogClasses.scrim}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeDialog();
          }}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="log-delay-title"
            aria-describedby="log-delay-description"
            className={dialogClasses.panel('md')}
          >
            {/* Modal heading */}
            <div className={dialogClasses.header}>
              <div className="min-w-0 flex-1">
                <h2 id="log-delay-title" className={dialogClasses.title}>
                  Log a Delay
                </h2>
                <p id="log-delay-description" className={dialogClasses.description}>
                  Record the reason for a delayed task or milestone.
                </p>
              </div>
              <DialogCloseButton
                onClose={closeDialog}
                disabled={isSubmitting}
                label="Close form"
              />
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Target type */}
              <Field label="Target Type" htmlFor="delay-target-type" required>
                <Select
                  id="delay-target-type"
                  value={targetType}
                  onChange={(event) =>
                    handleTargetTypeChange(event.target.value as DelayTargetType)
                  }
                  disabled={isSubmitting}
                  required
                >
                  <option value="TASK">Task</option>
                  <option value="MILESTONE">Milestone</option>
                </Select>
              </Field>

              {/* Target selection */}
              <div>
                <Label htmlFor="delay-target" required className="mb-2">
                  {targetType === 'TASK' ? 'Select Task' : 'Select Milestone'}
                </Label>
                <Select
                  id="delay-target"
                  value={selectedTargetId}
                  onChange={(event) => setTargetId(event.target.value)}
                  disabled={
                    isSubmitting || tasksLoading || availableTargets.length === 0
                  }
                  required
                  invalid={requestedTargetMissing}
                  aria-describedby={targetHelpId}
                >
                  {tasksLoading && targetType === 'TASK' ? (
                    <option value="">Loading tasks…</option>
                  ) : availableTargets.length === 0 ? (
                    <option value="">No {targetNoun}s available</option>
                  ) : (
                    <>
                      {!selectedTargetId && (
                        <option value="">Choose a {targetNoun}</option>
                      )}
                      {availableTargets.map((target) => (
                        <option key={target.id} value={target.id}>
                          {target.label}
                        </option>
                      ))}
                    </>
                  )}
                </Select>

                {requestedTargetMissing && (
                  <div role="alert">
                    <FieldError id="delay-target-error">
                      The {targetNoun} in the suggestion is no longer in this
                      project. Choose another one.
                    </FieldError>
                  </div>
                )}

                {noTargets && !requestedTargetMissing && (
                  <FieldHint id="delay-target-hint">
                    There are no available {targetNoun}s in this project.
                  </FieldHint>
                )}
              </div>

              {/* Delay category */}
              <Field label="Delay Category" htmlFor="delay-category" required>
                <Select
                  id="delay-category"
                  value={category}
                  onChange={(event) =>
                    setCategory(event.target.value as DelayCategory)
                  }
                  disabled={isSubmitting}
                  required
                >
                  {DELAY_CATEGORY_ORDER.map((value) => (
                    <option key={value} value={value}>
                      {DELAY_CATEGORY_LABELS[value]}
                    </option>
                  ))}
                </Select>
              </Field>

              {/* Optional explanation */}
              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <Label htmlFor="delay-explanation">Explanation</Label>
                  <span
                    id="delay-explanation-count"
                    className="font-mono text-xs tabular-nums text-muted"
                    aria-live="polite"
                  >
                    {explanation.length}/500
                  </span>
                </div>
                <Textarea
                  id="delay-explanation"
                  value={explanation}
                  onChange={(event) => setExplanation(event.target.value)}
                  maxLength={500}
                  rows={4}
                  placeholder="Describe the reason for the delay…"
                  disabled={isSubmitting}
                  aria-describedby="delay-explanation-count"
                  className="resize-y"
                />
              </div>

              {/* Error feedback */}
              {errorMessage && <Message tone="error">{errorMessage}</Message>}

              {/* Form actions */}
              <div className={dialogClasses.footer}>
                <Button variant="secondary" onClick={closeDialog} disabled={isSubmitting}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  loading={isSubmitting}
                  disabled={tasksLoading || !selectedTargetId}
                >
                  {isSubmitting ? 'Submitting…' : 'Log Delay'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
