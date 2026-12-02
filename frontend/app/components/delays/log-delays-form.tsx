
"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";

import { createProjectDelay } from "@/services/delayService";
import type {
  DelayCategory,
  DelayTargetType,
} from "@/types/delay";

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
  tasks: DelayTaskOption[];
  milestones: DelayMilestoneOption[];
  onSuccess?: () => void;
}

const DELAY_CATEGORIES: {
  value: DelayCategory;
  label: string;
}[] = [
  { value: "RESOURCE_SHORTAGE", label: "Resource Shortage" },
  { value: "SCOPE_CHANGE", label: "Scope Change" },
  { value: "EXTERNAL_FACTOR", label: "External Factor" },
  { value: "TECHNICAL_ISSUE", label: "Technical Issue" },
  { value: "COMMUNICATION_DELAY", label: "Communication Delay" },
  { value: "OTHER", label: "Other" },
];

export default function LogDelayForm({
  projectId,
  tasks,
  milestones,
  onSuccess,
}: LogDelayFormProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [targetType, setTargetType] =
    useState<DelayTargetType>("TASK");

  const [targetId, setTargetId] = useState("");
  const [category, setCategory] =
    useState<DelayCategory>("RESOURCE_SHORTAGE");

  const [explanation, setExplanation] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  // Get the available targets based on the selected type.
  const availableTargets = useMemo(() => {
    if (targetType === "TASK") {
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

  // Use the first available target when no valid target is selected.
  const selectedTargetId = availableTargets.some(
    (target) => target.id === targetId
  )
    ? targetId
    : availableTargets[0]?.id ?? "";

  // Use the native dialog for keyboard and focus handling.
  useEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  const openDialog = () => {
    setErrorMessage("");
    setSuccessMessage("");
    setTargetType("TASK");
    setTargetId(tasks[0]?.id ?? "");
    setCategory("RESOURCE_SHORTAGE");
    setExplanation("");
    setIsOpen(true);
  };

  const closeDialog = () => {
    if (isSubmitting) return;
    setIsOpen(false);
  };

  const handleTargetTypeChange = (
    value: DelayTargetType
  ) => {
    setTargetType(value);

    const nextTargets =
      value === "TASK" ? tasks : milestones;

    setTargetId(nextTargets[0]?.id ?? "");
    setErrorMessage("");
  };

  const handleSubmit = async (
    event: FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();
    setErrorMessage("");
    setSuccessMessage("");

    if (!projectId) {
      setErrorMessage("Project information is missing.");
      return;
    }

    if (!selectedTargetId) {
      setErrorMessage(
        `Please select a ${targetType.toLowerCase()}.`
      );
      return;
    }

    const trimmedExplanation = explanation.trim();

    if (trimmedExplanation.length > 500) {
      setErrorMessage(
        "Explanation must be 500 characters or fewer."
      );
      return;
    }

    setIsSubmitting(true);

    try {
      const result = await createProjectDelay(projectId, {
        targetType,
        targetId: selectedTargetId,
        category,
        ...(trimmedExplanation
          ? { explanation: trimmedExplanation }
          : {}),
      });

      setSuccessMessage(result.message);
      setIsOpen(false);
      setExplanation("");

      // Let the parent refresh the delay history.
      onSuccess?.();
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Unable to log the delay. Please try again."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* US17-F1: Open the log delay form */}
      <button
        type="button"
        onClick={openDialog}
        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[var(--color-brand-navy)] px-5 py-3 text-sm font-semibold text-white transition-colors hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-navy)]"
      >
        <span aria-hidden="true" className="text-lg leading-none">
          +
        </span>
        Log a Delay
      </button>

      {/* Success feedback */}
      {successMessage && (
        <div
          role="status"
          className="rounded-lg border border-gray-300 bg-white px-4 py-3 text-sm text-slate-800"
        >
          <span aria-hidden="true" className="mr-2 font-bold">
            ✓
          </span>
          {successMessage}
        </div>
      )}

      {/* Log delay modal */}
      <dialog
        ref={dialogRef}
        aria-labelledby="log-delay-title"
        aria-describedby="log-delay-description"
        onCancel={(event) => {
          event.preventDefault();
          closeDialog();
        }}
        onClose={() => setIsOpen(false)}
        onClick={(event) => {
          if (event.target === dialogRef.current) {
            closeDialog();
          }
        }}
        className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-2xl border border-gray-300 bg-white p-0 text-black shadow-2xl backdrop:bg-slate-950/40"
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
                    event.target.value as DelayTargetType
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
                Select {targetType === "TASK" ? "Task" : "Milestone"}
                <span className="ml-1 text-red-700">*</span>
              </label>

              <select
                id="delay-target"
                value={selectedTargetId}
                onChange={(event) => setTargetId(event.target.value)}
                disabled={isSubmitting || availableTargets.length === 0}
                required
                className="h-12 w-full rounded-lg border border-gray-500 bg-white px-3 text-sm text-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-navy)] disabled:bg-slate-100"
              >
                {availableTargets.length === 0 ? (
                  <option value="">
                    No {targetType.toLowerCase()}s available
                  </option>
                ) : (
                  availableTargets.map((target) => (
                    <option key={target.id} value={target.id}>
                      {target.label}
                    </option>
                  ))
                )}
              </select>

              {availableTargets.length === 0 && (
                <p className="text-sm text-slate-600">
                  There are no available {targetType.toLowerCase()}s
                  in this project.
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
                {DELAY_CATEGORIES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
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

                <span
                  className="text-xs text-slate-600"
                  aria-live="polite"
                >
                  {explanation.length}/500
                </span>
              </div>

              <textarea
                id="delay-explanation"
                value={explanation}
                onChange={(event) =>
                  setExplanation(event.target.value)
                }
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
                disabled={isSubmitting || !selectedTargetId}
                className="min-h-11 rounded-lg bg-[var(--color-brand-navy)] px-5 py-3 text-sm font-semibold text-white hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-navy)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSubmitting ? "Submitting..." : "Log Delay"}
              </button>
            </div>
          </form>
        </div>
      </dialog>
    </div>
  );
}
