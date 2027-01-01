'use client';

import React, { useCallback, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Dialog,
  EmptyState,
  Field,
  Input,
  Message,
  SkeletonRows,
  Textarea,
  tileClasses,
} from '@/components/ui';
import { cx } from '@/lib/cx';
import { formatDate } from '@/lib/format';
import { HEALTH_TONE, TONE_DOT, TONE_TEXT } from '@/lib/tones';
import {
  CreateMilestoneInput,
  HealthStatus,
  Milestone,
} from '@/types/milestone';
import { createMilestone, updateMilestone } from '@/services/milestoneService';
import { fetchProjectShares } from '@/services/stakeholderUpdateService';
import { useStakeholderList } from '@/hooks/use-stakeholder-list';
import type { ProjectMember } from '@/types/project';
import MilestoneSharing from './milestone-sharing';
import {
  buildCreateMilestonePayload,
  buildUpdateMilestonePayload,
  computeProjectMilestoneSummary,
  getMilestoneHealthStatus,
  MilestoneFormValues,
} from '@/lib/milestones';

interface ProjectMilestonesSectionProps {
  projectId: string;
  isProjectOwnerPM: boolean;
  shareMembers?: ProjectMember[];
  milestones: Milestone[];
  loading: boolean;
  loadError: string | null;
  onRetry: () => void;
  onMilestonesChanged: () => void;
  /** Opens the edit dialog from outside (US11 suggestions); a new `id` opens it again. */
  editRequest?: { id: number; milestoneId: string } | null;
}

/** Badge labels in Title Case (W5); the shared labels are sentence case. */
const HEALTH_BADGE_LABELS: Record<HealthStatus, string> = {
  RED: 'Urgent',
  YELLOW: 'Attention Needed',
  GREEN: 'On Track',
};

export default function ProjectMilestonesSection({
  projectId,
  isProjectOwnerPM,
  shareMembers,
  milestones,
  loading,
  loadError,
  onRetry,
  onMilestonesChanged,
  editRequest = null,
}: ProjectMilestonesSectionProps) {
  const loadShares = useCallback(() => fetchProjectShares(projectId), [projectId]);
  const canShare = isProjectOwnerPM && shareMembers !== undefined;
  const shares = useStakeholderList(canShare ? loadShares : null);
  const byMilestone = new Map(shares.rows?.map((share) => [share.milestoneId, share]));
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingMilestone, setEditingMilestone] = useState<Milestone | null>(null);
  const [formValues, setFormValues] = useState<MilestoneFormValues>({
    name: '',
    description: '',
    targetDate: '',
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  // Shown when an outside edit request names a milestone that no longer exists.
  const [requestNotice, setRequestNotice] = useState<string | null>(null);

  const summary = useMemo(
    () => computeProjectMilestoneSummary(milestones),
    [milestones],
  );

  const openCreateModal = () => {
    setRequestNotice(null);
    setEditingMilestone(null);
    setFormError(null);
    setFormValues({
      name: '',
      description: '',
      targetDate: '',
    });
    setIsModalOpen(true);
  };

  const openEditModal = (milestone: Milestone) => {
    setRequestNotice(null);
    setEditingMilestone(milestone);
    setFormError(null);
    setFormValues({
      name: milestone.name,
      description: milestone.description ?? '',
      targetDate: milestone.targetDate,
    });
    setIsModalOpen(true);
  };

  // Handle an outside edit request once the list has loaded, adjusting state while rendering.
  const [handledRequestId, setHandledRequestId] = useState<number | null>(null);
  if (
    editRequest &&
    editRequest.id !== handledRequestId &&
    isProjectOwnerPM &&
    !loading &&
    !loadError
  ) {
    setHandledRequestId(editRequest.id);
    const requested = milestones.find((m) => m.id === editRequest.milestoneId);
    if (requested) {
      setRequestNotice(null);
      openEditModal(requested);
    } else {
      setRequestNotice('That milestone is no longer in this project.');
    }
  }

  const closeModal = () => {
    if (submitting) return;
    setRequestNotice(null);
    setIsModalOpen(false);
    setEditingMilestone(null);
    setFormError(null);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isProjectOwnerPM || submitting) return;

    setFormError(null);
    const trimmedName = formValues.name.trim();

    if (!trimmedName) {
      setFormError('Milestone name is required.');
      return;
    }
    if (trimmedName.length > 150) {
      setFormError('Milestone name must be 150 characters or fewer.');
      return;
    }
    if (formValues.description.trim().length > 2000) {
      setFormError('Description must be 2000 characters or fewer.');
      return;
    }
    if (!formValues.targetDate) {
      setFormError('Enter a valid target date.');
      return;
    }

    setSubmitting(true);
    setFeedbackMessage(null);
    setRequestNotice(null);

    try {
      if (!editingMilestone) {
        const payload: CreateMilestoneInput = buildCreateMilestonePayload(formValues);
        const res = await createMilestone(projectId, payload);
        setFeedbackMessage(res.message);
      } else {
        const diff = buildUpdateMilestonePayload(editingMilestone, formValues);
        if (Object.keys(diff).length === 0) {
          setIsModalOpen(false);
          setEditingMilestone(null);
          return;
        }
        const res = await updateMilestone(editingMilestone.id, diff);
        setFeedbackMessage(res.message);
      }

      setIsModalOpen(false);
      setEditingMilestone(null);
      onMilestonesChanged();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save milestone.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card className="mt-4">
      <CardHeader
        title="Project Milestones"
        actions={
          isProjectOwnerPM ? (
            <Button onClick={openCreateModal} icon={<Plus aria-hidden="true" />}>
              New Milestone
            </Button>
          ) : undefined
        }
      />

      <div className="space-y-4">
        {/* Project Summary Banner (US06 AC) */}
        {!loading && !loadError && milestones.length > 0 && (
          <div
            className={tileClasses({ className: 'flex flex-col gap-3 bg-canvas sm:flex-row sm:items-center sm:justify-between' })}
            role="region"
            aria-label="Milestone summary"
          >
            <div>
              <p className="text-xs font-medium uppercase tracking-caps text-muted">Schedule Overview</p>
              <p className="mt-1 text-base font-semibold text-ink">{summary.summaryText}</p>
            </div>
            <div className="flex min-w-52 items-center gap-3">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-divider">
                <div
                  className="h-full rounded-full bg-brand-navy transition-all duration-200"
                  style={{ width: `${summary.overallCompletionPercent}%` }}
                />
              </div>
              <span className="font-mono text-xs font-semibold tabular-nums text-ink">
                {summary.completedMilestones}/{summary.totalMilestones}
              </span>
            </div>
          </div>
        )}

        {requestNotice && <Message tone="error">{requestNotice}</Message>}

        {feedbackMessage && <Message tone="success">{feedbackMessage}</Message>}

        {canShare && milestones.length > 0 && (
          shares.error ? (
            <Message action={<Button size="compact" variant="secondary" onClick={shares.reload}>Try Again</Button>}>
              Unable to load public sharing. {shares.error}
            </Message>
          ) : shares.rows === null ? (
            <p className="text-sm text-muted" role="status">Loading sharing status…</p>
          ) : (
            <div className="flex justify-end">
              <Button variant="ghost" size="compact" onClick={shares.reload}>Refresh sharing status</Button>
            </div>
          )
        )}

        {loadError ? (
          <Message
            tone="error"
            action={
              <Button variant="secondary" size="compact" onClick={onRetry}>
                Try Again
              </Button>
            }
          >
            {loadError}
          </Message>
        ) : loading ? (
          <SkeletonRows label="Loading project milestones…" rows={3} />
        ) : milestones.length === 0 ? (
          <EmptyState
            title="No Milestones Yet"
            description={
              isProjectOwnerPM
                ? 'No milestones have been defined for this project yet. Add one to set key project checkpoints.'
                : 'No milestones have been defined for this project yet.'
            }
            action={
              isProjectOwnerPM ? (
                <Button onClick={openCreateModal} icon={<Plus aria-hidden="true" />}>
                  New Milestone
                </Button>
              ) : undefined
            }
          />
        ) : (
          /* Project Timeline View */
          <ol className="relative ml-2 space-y-4 border-l-2 border-edge">
            {milestones.map((milestone) => {
              const health = getMilestoneHealthStatus(milestone);
              const tone = HEALTH_TONE[health];
              const isRed = health === 'RED';

              return (
                <li key={milestone.id} className="relative ml-6">
                  {/* Timeline node dot */}
                  <span
                    aria-hidden="true"
                    className={cx(
                      'absolute top-5 -left-8 size-3.5 rounded-full ring-4 ring-surface',
                      TONE_DOT[tone],
                    )}
                  />

                  <div
                    className={tileClasses({
                      className: isRed ? 'border-danger-edge bg-danger-box' : undefined,
                    })}
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-semibold text-ink">{milestone.name}</h3>
                          <Badge tone={tone}>{HEALTH_BADGE_LABELS[health]}</Badge>
                          {isRed && (
                            <Badge tone="danger" dot={false}>
                              Overdue
                            </Badge>
                          )}
                          {milestone.isCompleted && (
                            <Badge tone="success" dot={false}>
                              Completed
                            </Badge>
                          )}
                        </div>

                        {milestone.description && (
                          <p className="text-sm text-body">{milestone.description}</p>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-4">
                        <div className="text-left sm:text-right">
                          <p className="text-xs font-medium uppercase tracking-caps text-muted">Target Date</p>
                          <p
                            className={cx(
                              'font-mono text-sm font-semibold tabular-nums',
                              isRed ? TONE_TEXT.danger : 'text-ink',
                            )}
                          >
                            {formatDate(milestone.targetDate)}
                          </p>
                        </div>

                        {isProjectOwnerPM && (
                          <Button variant="secondary" size="compact" onClick={() => openEditModal(milestone)}>
                            Edit
                          </Button>
                        )}
                      </div>
                    </div>

                    {/* Visual Progress Bar */}
                    <div className="mt-4">
                      <div className="mb-1.5 flex items-center justify-between text-xs">
                        <span className="text-muted">
                          <span className="font-mono tabular-nums">
                            {milestone.completedTasks} of {milestone.totalTasks}
                          </span>{' '}
                          tasks completed
                        </span>
                        <span
                          className={cx(
                            'font-mono font-semibold tabular-nums',
                            isRed ? TONE_TEXT.danger : 'text-ink',
                          )}
                        >
                          {milestone.completionPercent}%
                        </span>
                      </div>
                      <div
                        className="h-2 w-full overflow-hidden rounded-full bg-divider"
                        role="progressbar"
                        aria-valuenow={milestone.completionPercent}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`${milestone.name} completion`}
                      >
                        <div
                          className="h-full rounded-full bg-brand-navy transition-all duration-200"
                          style={{ width: `${milestone.completionPercent}%` }}
                        />
                      </div>
                    </div>
                    {canShare && shares.rows && (
                      <MilestoneSharing
                        milestone={milestone}
                        members={shareMembers}
                        share={byMilestone.get(milestone.id)}
                        onChanged={(updated) => {
                          shares.setRows((rows) => {
                            const others = rows?.filter((row) => row.milestoneId !== milestone.id) ?? [];
                            return updated ? [...others, updated] : others;
                          });
                        }}
                      />
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      {/* Create / Edit Milestone Modal (PM only) */}
      <Dialog
        open={isModalOpen && isProjectOwnerPM}
        onClose={closeModal}
        title={editingMilestone ? 'Edit Milestone' : 'New Milestone'}
        titleId="milestone-modal-title"
        size="md"
        closeDisabled={submitting}
      >
        <form onSubmit={handleFormSubmit} className="space-y-4">
          {formError && <Message tone="error">{formError}</Message>}

          <Field label="Milestone Name" htmlFor="milestone-name" required>
            <Input
              id="milestone-name"
              type="text"
              maxLength={150}
              value={formValues.name}
              onChange={(e) => setFormValues({ ...formValues, name: e.target.value })}
              placeholder="e.g. Foundation complete"
              required
            />
          </Field>

          <Field label="Description" htmlFor="milestone-description">
            <Textarea
              id="milestone-description"
              rows={3}
              maxLength={2000}
              value={formValues.description}
              onChange={(e) => setFormValues({ ...formValues, description: e.target.value })}
              placeholder="Optional scope or sign-off criteria…"
            />
          </Field>

          <Field
            label="Target Date"
            htmlFor="milestone-target-date"
            required
            hint="Completion % is calculated automatically from tasks linked to this milestone."
            hintId="milestone-target-date-hint"
          >
            <Input
              id="milestone-target-date"
              type="date"
              value={formValues.targetDate}
              onChange={(e) => setFormValues({ ...formValues, targetDate: e.target.value })}
              aria-describedby="milestone-target-date-hint"
              required
            />
          </Field>

          <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
            <Button variant="secondary" onClick={closeModal} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              {submitting ? 'Saving…' : editingMilestone ? 'Save Changes' : 'Create Milestone'}
            </Button>
          </div>
        </form>
      </Dialog>
    </Card>
  );
}
