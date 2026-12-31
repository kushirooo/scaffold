"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button, Dialog, Label, Message, Textarea } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { getTodayKualaLumpur } from "@/lib/tasks";
import { fetchAttachment } from "@/services/attachmentService";
import type {
  ImpactEntry,
  ImpactEntryReview,
  ImpactFile,
  ImpactStatus,
} from "@/types/impact";
import {
  MAX_IMPACT_FILES,
  MAX_IMPACT_FILE_SIZE_BYTES,
  formatFundsRaised,
  formatImpactStatusLine,
  formatImpactTimelineLabel,
  getImpactStatusStyles,
} from "@/lib/impact";
import {
  createImpactEntry,
  deleteImpactEntry,
  deleteImpactFile,
  unverifyImpactEntry,
  updateImpactEntry,
  uploadImpactFile,
  verifyImpactEntry,
} from "@/services/impactService";
import { ImpactHistoryDialog } from "./impact-history";

type ManagedEntry = ImpactEntry & { projectName?: string };
type ImpactEntriesManagerProps = { onReload: () => void } & (
  | {
      userRole: "PROJECT_MANAGER";
      projectId: string;
      initialEntries: ImpactEntry[];
    }
  | {
      userRole: "ADMIN";
      queueStatus: ImpactStatus;
      initialEntries: ImpactEntryReview[];
    }
);

export function ImpactEntriesManager(props: ImpactEntriesManagerProps) {
  const isAdmin = props.userRole === "ADMIN";

  const [entries, setEntries] = useState<ManagedEntry[]>(props.initialEntries);
  const [editingId, setEditingId] = useState<string | null>(null);
  const titleInput = useRef<HTMLInputElement>(null);
  const [historyEntry, setHistoryEntry] = useState<ImpactEntry | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    type: "delete" | "unverify";
    entry: ImpactEntry;
  } | null>(null);
  const [reason, setReason] = useState("");
  const [staleReview, setStaleReview] = useState(false);

  // Form state (used for both create & edit)
  const [occurredOn, setOccurredOn] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [beneficiaries, setBeneficiaries] = useState("");
  const [hoursWorked, setHoursWorked] = useState("");
  const [fundsRaised, setFundsRaised] = useState("");

  // File upload state keyed by entry id
  const [uploadingEntryId, setUploadingEntryId] = useState<string | null>(null);

  const [isSaving, setIsSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = isSaving || uploadingEntryId !== null || busyId !== null;

  useEffect(() => {
    if (editingId !== null) titleInput.current?.focus();
  }, [editingId]);

  function updateEntry(entry: ImpactEntry) {
    setEntries((current) => {
      if (props.userRole === "ADMIN" && props.queueStatus !== entry.status) {
        return current.filter((item) => item.id !== entry.id);
      }
      const updated = current.map((item) =>
        item.id === entry.id ? { ...item, ...entry } : item,
      );
      return isAdmin
        ? updated
        : updated.sort((left, right) =>
            right.occurredOn.localeCompare(left.occurredOn),
          );
    });
  }

  function showError(failure: unknown, message: string) {
    setError(failure instanceof Error ? failure.message : message);
    setStaleReview(
      failure instanceof ApiError &&
        failure.status === 409 &&
        [
          "IMPACT_CHANGED",
          "IMPACT_NOT_PENDING",
          "IMPACT_NOT_VERIFIED",
        ].includes(failure.code ?? ""),
    );
  }

  function beginAction() {
    setError(null);
    setFeedback(null);
    setStaleReview(false);
  }

  function resetForm() {
    setEditingId(null);
    setOccurredOn("");
    setTitle("");
    setDescription("");
    setBeneficiaries("");
    setHoursWorked("");
    setFundsRaised("");
  }

  function startEdit(entry: ImpactEntry) {
    beginAction();
    setEditingId(entry.id);
    setOccurredOn(entry.occurredOn);
    setTitle(entry.title);
    setDescription(entry.description ?? "");
    setBeneficiaries(
      entry.beneficiaries !== null ? String(entry.beneficiaries) : "",
    );
    setHoursWorked(entry.hoursWorked !== null ? String(entry.hoursWorked) : "");
    setFundsRaised(entry.fundsRaised !== null ? String(entry.fundsRaised) : "");
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy || (props.userRole === "ADMIN" && !editingId)) return;
    beginAction();
    if (!title.trim()) {
      setError("Enter a title for the impact entry.");
      return;
    }

    const payload = {
      occurredOn,
      title: title.trim(),
      description: description.trim() || null,
      beneficiaries: beneficiaries.trim() ? Number(beneficiaries) : null,
      hoursWorked: hoursWorked.trim() ? Number(hoursWorked) : null,
      fundsRaised: fundsRaised.trim() ? Number(fundsRaised) : null,
    };

    setIsSaving(true);
    try {
      if (editingId) {
        const res = await updateImpactEntry(editingId, payload);
        updateEntry(res.data);
        setFeedback(res.message);
      } else if (props.userRole === "PROJECT_MANAGER") {
        const res = await createImpactEntry(props.projectId, payload);
        setEntries((prev) =>
          [res.data, ...prev].sort((left, right) =>
            right.occurredOn.localeCompare(left.occurredOn),
          ),
        );
        setFeedback(res.message);
      }
      resetForm();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save impact entry.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete(entry: ImpactEntry) {
    if (busy) return;
    setConfirmAction(null);
    beginAction();
    setBusyId(entry.id);
    try {
      const res = await deleteImpactEntry(entry.id);
      setEntries((prev) => prev.filter((item) => item.id !== entry.id));
      if (editingId === entry.id) resetForm();
      setFeedback(res.message);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to delete impact entry.",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleFileUpload(entryId: string, file: File | null) {
    if (busy || !file) return;
    beginAction();
    if (file.size > MAX_IMPACT_FILE_SIZE_BYTES) {
      setError("Each file must be 5 MB or smaller.");
      return;
    }

    setUploadingEntryId(entryId);
    try {
      const res = await uploadImpactFile(entryId, file);
      updateEntry(res.data);
      setFeedback(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload file.");
    } finally {
      setUploadingEntryId(null);
    }
  }

  async function handleDeleteFile(entryId: string, attachmentId: string) {
    if (busy) return;
    beginAction();
    setBusyId(attachmentId);
    try {
      const res = await deleteImpactFile(entryId, attachmentId);
      updateEntry(res.data);
      setFeedback(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove file.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleVerify(entry: ImpactEntry) {
    if (busy) return;
    beginAction();
    setBusyId(entry.id);
    try {
      const res = await verifyImpactEntry(entry.id, entry.updatedAt);
      updateEntry(res.data);
      if (editingId === entry.id) resetForm();
      setFeedback(res.message);
    } catch (err) {
      showError(err, "Failed to verify impact entry.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleUnverify(entry: ImpactEntry) {
    if (busy || !reason.trim()) return;
    setConfirmAction(null);
    beginAction();
    setBusyId(entry.id);
    try {
      const res = await unverifyImpactEntry(entry.id, reason.trim());
      updateEntry(res.data);
      if (editingId === entry.id) resetForm();
      setFeedback(res.message);
    } catch (err) {
      showError(err, "Failed to remove verification.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDownload(file: ImpactFile) {
    if (busy) return;
    beginAction();
    setBusyId(file.id);
    try {
      const blob = await fetchAttachment(file.id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = file.fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (failure) {
      showError(failure, "Could not download the report.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800"
        >
          {feedback}
        </div>
      )}

      {error && (
        <Message
          action={
            staleReview ? (
              <Button
                size="compact"
                variant="secondary"
                onClick={props.onReload}
              >
                Reload queue
              </Button>
            ) : undefined
          }
        >
          {error}
        </Message>
      )}

      {/* Create / Edit Form */}
      {(!isAdmin || editingId) && (
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                {editingId ? "Edit Impact Entry" : "Record Community Impact"}
              </h3>
              <p className="text-xs text-slate-500">
                {editingId && !isAdmin
                  ? "Saving changes to a verified entry will send it back for admin verification."
                  : 'Verified entries appear on the public project page with a "Verified by Admin" badge.'}
              </p>
            </div>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel edit
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-1">
              <label
                htmlFor="impact-date"
                className="text-sm font-medium text-slate-700"
              >
                Date *
              </label>
              <input
                id="impact-date"
                type="date"
                required
                min="2000-01-01"
                max={getTodayKualaLumpur()}
                value={occurredOn}
                onChange={(e) => setOccurredOn(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#08086F] focus:outline-none"
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label
                htmlFor="impact-title"
                className="text-sm font-medium text-slate-700"
              >
                Title *
              </label>
              <input
                id="impact-title"
                ref={titleInput}
                type="text"
                required
                maxLength={150}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Helped 50 students move into new classrooms"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#08086F] focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="impact-description"
              className="text-sm font-medium text-slate-700"
            >
              Description
            </label>
            <textarea
              id="impact-description"
              rows={2}
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional context or outcome details (max 1,000 characters)."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#08086F] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-1">
              <label
                htmlFor="impact-beneficiaries"
                className="text-sm font-medium text-slate-700"
              >
                Beneficiaries served
              </label>
              <input
                id="impact-beneficiaries"
                type="number"
                min={0}
                max={10000000}
                step={1}
                value={beneficiaries}
                onChange={(e) => setBeneficiaries(e.target.value)}
                placeholder="e.g. 50"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#08086F] focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="impact-hours"
                className="text-sm font-medium text-slate-700"
              >
                Hours worked
              </label>
              <input
                id="impact-hours"
                type="number"
                min={0}
                max={10000000}
                step={1}
                value={hoursWorked}
                onChange={(e) => setHoursWorked(e.target.value)}
                placeholder="e.g. 320"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#08086F] focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="impact-funds"
                className="text-sm font-medium text-slate-700"
              >
                Funds raised (RM)
              </label>
              <input
                id="impact-funds"
                type="number"
                min={0}
                max={999999999999.99}
                step="0.01"
                value={fundsRaised}
                onChange={(e) => setFundsRaised(e.target.value)}
                placeholder="e.g. 1500.00"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#08086F] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#08086F] px-4 py-2 text-sm font-medium text-white hover:bg-[#08086F]/90 disabled:opacity-50"
            >
              {isSaving
                ? "Saving..."
                : editingId
                  ? "Save Changes"
                  : "Add Impact Entry"}
            </button>
          </div>
        </form>
      )}

      {/* Entries List */}
      <div className="space-y-4">
        <h3 className="text-base font-semibold text-slate-900">
          Recorded Entries ({entries.length})
        </h3>

        {entries.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500">
            No impact entries recorded yet.
          </div>
        ) : (
          entries.map((entry) => {
            const canDelete = isAdmin || entry.status === "PENDING";
            return (
              <div
                key={entry.id}
                className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold wrap-break-word text-slate-900">
                      {formatImpactTimelineLabel(entry.occurredOn, entry.title)}
                    </h4>
                    {entry.projectName && (
                      <p className="mt-1 text-xs wrap-break-word text-muted">
                        {entry.projectName}
                      </p>
                    )}
                    <span
                      className={`mt-1 inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${getImpactStatusStyles(
                        entry.status,
                      )}`}
                    >
                      {formatImpactStatusLine(entry.status, entry.verifiedAt)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => startEdit(entry)}
                      disabled={busy}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Edit
                    </button>
                    <Button
                      size="compact"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => setHistoryEntry(entry)}
                    >
                      History
                    </Button>

                    {isAdmin && entry.status === "PENDING" && (
                      <button
                        type="button"
                        onClick={() => handleVerify(entry)}
                        disabled={busy}
                        className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        Verify
                      </button>
                    )}

                    {isAdmin && entry.status === "VERIFIED" && (
                      <button
                        type="button"
                        onClick={() => {
                          setReason("");
                          setConfirmAction({ type: "unverify", entry });
                        }}
                        disabled={busy}
                        className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                      >
                        Unverify
                      </button>
                    )}

                    {canDelete && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmAction({ type: "delete", entry })
                        }
                        disabled={busy}
                        className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>

                {entry.description && (
                  <p className="text-sm wrap-break-word whitespace-pre-wrap text-slate-600">
                    {entry.description}
                  </p>
                )}

                <div className="flex flex-wrap gap-3 text-xs text-slate-600">
                  {entry.beneficiaries !== null && (
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-medium">
                      {entry.beneficiaries.toLocaleString()} beneficiaries
                    </span>
                  )}
                  {entry.hoursWorked !== null && (
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-medium">
                      {entry.hoursWorked.toLocaleString()} hours
                    </span>
                  )}
                  {entry.fundsRaised !== null && (
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-medium">
                      {formatFundsRaised(entry.fundsRaised)} raised
                    </span>
                  )}
                </div>

                {/* Files */}
                <div className="border-t border-slate-100 pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-500">
                      Proof files ({entry.files.length}/{MAX_IMPACT_FILES})
                    </span>
                    {entry.files.length < MAX_IMPACT_FILES && (
                      <label className="cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 focus-within:outline-2 focus-within:outline-brand-navy hover:bg-slate-50">
                        {uploadingEntryId === entry.id
                          ? "Uploading..."
                          : "Attach PDF / Image"}
                        <input
                          type="file"
                          accept="application/pdf,image/jpeg,image/png,image/webp"
                          className="sr-only"
                          aria-label={`Attach PDF or image to ${entry.title}`}
                          disabled={busy}
                          onChange={(e) => {
                            handleFileUpload(
                              entry.id,
                              e.target.files?.[0] ?? null,
                            );
                            e.target.value = "";
                          }}
                        />
                      </label>
                    )}
                  </div>

                  {entry.files.length > 0 && (
                    <ul className="mt-2 space-y-1.5">
                      {entry.files.map((file) => (
                        <li
                          key={file.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs"
                        >
                          <button
                            type="button"
                            onClick={() => void handleDownload(file)}
                            disabled={busy}
                            className="min-w-0 text-left font-medium wrap-anywhere text-brand-navy hover:underline"
                          >
                            Download {file.fileName}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteFile(entry.id, file.id)}
                            disabled={busy}
                            className="text-red-700 hover:underline disabled:opacity-50"
                          >
                            Remove
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
      {historyEntry && (
        <ImpactHistoryDialog
          id={historyEntry.id}
          title={historyEntry.title}
          onClose={() => setHistoryEntry(null)}
        />
      )}
      {confirmAction && (
        <Dialog
          open
          onClose={() => setConfirmAction(null)}
          titleId="impact-confirm-title"
          size="sm"
          title={
            confirmAction.type === "delete"
              ? "Delete this impact entry?"
              : "Remove admin verification?"
          }
          description={confirmAction.entry.title}
          footer={
            <>
              <Button
                variant="secondary"
                onClick={() => setConfirmAction(null)}
              >
                Cancel
              </Button>
              {confirmAction.type === "delete" ? (
                <Button
                  variant="danger"
                  onClick={() => void handleDelete(confirmAction.entry)}
                >
                  Delete entry
                </Button>
              ) : (
                <Button
                  variant="danger"
                  disabled={!reason.trim()}
                  onClick={() => void handleUnverify(confirmAction.entry)}
                >
                  Remove verification
                </Button>
              )}
            </>
          }
        >
          {confirmAction.type === "unverify" && (
            <div className="space-y-1">
              <Label htmlFor="impact-unverify-reason" required>
                Reason
              </Label>
              <Textarea
                id="impact-unverify-reason"
                maxLength={500}
                required
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </div>
          )}
        </Dialog>
      )}
    </div>
  );
}
