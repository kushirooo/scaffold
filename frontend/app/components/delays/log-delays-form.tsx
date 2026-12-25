'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';

import { createProjectDelay } from '@/services/delayService';
import { fetchProjectTasks } from '@/services/taskService';
import { useModalA11y } from '@/hooks/use-modal-a11y';
import { DELAY_CATEGORY_LABELS, DELAY_CATEGORY_ORDER } from '@/lib/delays';
import type { DelayCategory, DelayTargetType } from '@/types/delay';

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

  return (
    <>
      {/* US17-F1: Open the log delay form */}
      <button
        type="button"
        onClick={() => openDialog()}
        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[var(--color-brand-navy)] px-5 py-3 text-sm font-semibold text-white transition-colors hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-navy)]"
      >
        <span aria-hidden="true" className="text-lg leading-none">
          +
        </span>
        Log a Delay
      </button>

      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4"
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
            className="max-h-[calc(100dvh-2rem)] w-full max-w-xl overflow-y-auto rounded-2xl border border-gray-300 bg-white p-0 text-black shadow-2xl"
          >
            <div className="p-6 sm:p-8">
              {/* Modal heading */}
              <div className="mb-6 flex items-start justify-between gap-4">
                <div>
                  <h2
                    id="log-delay-title"
                    className="text-2xl font-semibold text-[var(--color-brand-navy)]"
                  >
                    Log a Delay
                  </h2>

                  <p
                    id="log-delay-description"
                    className="mt-2 text-sm text-slate-700"
                  >
                    Record the reason for a delayed task or milestone.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={closeDialog}
                  disabled={isSubmitting}
                  aria-label="Close form"
                  className="flex size-11 shrink-0 items-center justify-center rounded-lg text-xl text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-navy)] disabled:opacity-50"
                >
                  ×
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-5">
                {/* Target type */}
                <div className="space-y-2">
                  <label
                    htmlFor="delay-target-type"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Target Type
                    <span className="ml-1 text-red-700">*</span>
                  </label>

                  <select
                    id="delay-target-type"
                    value={targetType}
                    onChange={(event) =>
                      handleTargetTypeChange(
                        event.target.value as DelayTargetType,
                      )
                    }
                    disabled={isSubmitting}
                    className="h-12 w-full rounded-lg border border-gray-500 bg-white px-3 text-sm text-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-navy)] disabled:bg-slate-100"
                  >
                    <option value="TASK">Task</option>
                    <option value="MILESTONE">Milestone</option>
                  </select>
                </div>

                {/* Target selection */}
                <div className="space-y-2">
                  <label
                    htmlFor="delay-target"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Select {targetType === 'TASK' ? 'Task' : 'Milestone'}
                    <span className="ml-1 text-red-700">*</span>
                  </label>

                  <select
                    id="delay-target"
                    value={selectedTargetId}
                    onChange={(event) => setTargetId(event.target.value)}
                    disabled={
                      isSubmitting ||
                      tasksLoading ||
                      availableTargets.length === 0
                    }
                    required
                    className="h-12 w-full rounded-lg border border-gray-500 bg-white px-3 text-sm text-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-navy)] disabled:bg-slate-100"
                  >
                    {tasksLoading && targetType === 'TASK' ? (
                      <option value="">Loading tasks…</option>
                    ) : availableTargets.length === 0 ? (
                      <option value="">
                        No {targetType.toLowerCase()}s available
                      </option>
                    ) : (
                      <>
                        {!selectedTargetId && (
                          <option value="">
                            Choose a {targetType.toLowerCase()}
                          </option>
                        )}
                        {availableTargets.map((target) => (
                          <option key={target.id} value={target.id}>
                            {target.label}
                          </option>
                        ))}
                      </>
                    )}
                  </select>

                  {requestedTargetMissing && (
                    <p role="alert" className="text-sm text-red-800">
                      The {targetType.toLowerCase()} in the suggestion is no
                      longer in this project. Choose another one.
                    </p>
                  )}

                  {availableTargets.length === 0 &&
                    !(tasksLoading && targetType === 'TASK') && (
                      <p className="text-sm text-slate-600">
                        There are no available {targetType.toLowerCase()}s in
                        this project.
                      </p>
                    )}
                </div>

                {/* Delay category */}
                <div className="space-y-2">
                  <label
                    htmlFor="delay-category"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Delay Category
                    <span className="ml-1 text-red-700">*</span>
                  </label>

                  <select
                    id="delay-category"
                    value={category}
                    onChange={(event) =>
                      setCategory(event.target.value as DelayCategory)
                    }
                    disabled={isSubmitting}
                    className="h-12 w-full rounded-lg border border-gray-500 bg-white px-3 text-sm text-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-navy)] disabled:bg-slate-100"
                  >
                    {DELAY_CATEGORY_ORDER.map((value) => (
                      <option key={value} value={value}>
                        {DELAY_CATEGORY_LABELS[value]}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Optional explanation */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="delay-explanation"
                      className="block text-sm font-medium text-slate-800"
                    >
                      Explanation
                      <span className="ml-2 text-xs font-normal text-slate-600">
                        Optional
                      </span>
                    </label>

                    <span className="text-xs text-slate-600" aria-live="polite">
                      {explanation.length}/500
                    </span>
                  </div>

                  <textarea
                    id="delay-explanation"
                    value={explanation}
                    onChange={(event) => setExplanation(event.target.value)}
                    maxLength={500}
                    rows={4}
                    placeholder="Describe the reason for the delay..."
                    disabled={isSubmitting}
                    className="w-full resize-y rounded-lg border border-gray-500 bg-white px-3 py-3 text-sm text-slate-800 placeholder:text-slate-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-navy)] disabled:bg-slate-100"
                  />
                </div>

                {/* Error feedback */}
                {errorMessage && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-700 bg-red-50 px-4 py-3 text-sm text-red-900"
                  >
                    {errorMessage}
                  </div>
                )}

                {/* Form actions */}
                <div className="flex flex-col-reverse gap-3 border-t border-gray-200 pt-5 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={closeDialog}
                    disabled={isSubmitting}
                    className="min-h-11 rounded-lg border border-gray-500 bg-white px-5 py-3 text-sm font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-navy)] disabled:opacity-50"
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    disabled={isSubmitting || tasksLoading || !selectedTargetId}
                    className="min-h-11 rounded-lg bg-[var(--color-brand-navy)] px-5 py-3 text-sm font-semibold text-white hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-navy)] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isSubmitting ? 'Submitting...' : 'Log Delay'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
