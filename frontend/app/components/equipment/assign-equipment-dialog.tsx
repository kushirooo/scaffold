'use client';

import { useEffect, useState, type FormEvent } from 'react';
import {
  Button,
  Dialog,
  Field,
  FieldError,
  FieldHint,
  Input,
  Label,
  Message,
  Select,
  dialogClasses,
} from '@/components/ui';
import { ApiError } from '@/lib/api';
import { getTodayKualaLumpur } from '@/lib/tasks';
import { TONE_TEXT } from '@/lib/tones';
import { fetchProjects } from '@/services/projectService';
import type { Project } from '@/types/project';
import type {
  CreateEquipmentAssignmentInput,
  Equipment,
} from '@/types/equipment';

type AssignEquipmentDialogProps = {
  equipment: Equipment;
  submitting: boolean;
  submitError: string | null;
  onClose: () => void;
  onAssign: (input: CreateEquipmentAssignmentInput) => Promise<void>;
};

function getMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error
    ? error.message
    : 'Unable to load your projects.';
}

export default function AssignEquipmentDialog({
  equipment,
  submitting,
  submitError,
  onClose,
  onAssign,
}: AssignEquipmentDialogProps) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [projectsError, setProjectsError] = useState<string | null>(null);
  const [projectId, setProjectId] = useState('');
  const [checkoutDate, setCheckoutDate] = useState('');
  const [expectedReturnDate, setExpectedReturnDate] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;

    const loadProjects = async () => {
      setProjectsLoading(true);
      setProjectsError(null);
      try {
        // Sprint 2 contract: GET /projects returns the PM's non-archived projects.
        const result = await fetchProjects();
        if (cancelled) return;
        const activeProjects = result.filter((project) => !project.isArchived);
        setProjects(activeProjects);
        setProjectId((current) => current || activeProjects[0]?.id || '');
      } catch (error) {
        if (!cancelled) setProjectsError(getMessage(error));
      } finally {
        if (!cancelled) setProjectsLoading(false);
      }
    };

    void loadProjects();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setValidationError(null);

    if (!projectId) {
      setValidationError('Select a project before assigning this equipment.');
      return;
    }

    const today = getTodayKualaLumpur();
    if (checkoutDate && checkoutDate > today) {
      setValidationError('Checkout date cannot be after today.');
      return;
    }

    const effectiveCheckoutDate = checkoutDate || today;
    if (expectedReturnDate && expectedReturnDate < effectiveCheckoutDate) {
      setValidationError(
        'Expected return date cannot be before the checkout date.',
      );
      return;
    }

    const input: CreateEquipmentAssignmentInput = { projectId };
    // Leave checkoutDate omitted when blank so the server applies today's date.
    if (checkoutDate) input.checkoutDate = checkoutDate;
    if (expectedReturnDate) input.expectedReturnDate = expectedReturnDate;
    await onAssign(input);
  };

  const close = () => {
    if (!submitting) onClose();
  };
  const noProjects = !projectsLoading && !projectsError && projects.length === 0;
  const projectDescribedBy = [
    'equipment-project-hint',
    projectsError ? 'equipment-project-error' : null,
    noProjects ? 'equipment-project-empty' : null,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <Dialog
      closeOnScrim
      open
      onClose={close}
      title="Assign Equipment"
      titleId="assign-equipment-dialog-title"
      description={
        <>
          Assign <span className="font-semibold text-ink">{equipment.name}</span>{' '}
          to one of your projects.
        </>
      }
      size="md"
      closeDisabled={submitting}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <Label htmlFor="equipment-project" required className="mb-2">
            Project
          </Label>
          <Select
            id="equipment-project"
            required
            value={projectId}
            onChange={(event) => setProjectId(event.target.value)}
            disabled={projectsLoading || projects.length === 0 || submitting}
            invalid={Boolean(projectsError)}
            aria-describedby={projectDescribedBy}
          >
            {projectsLoading ? (
              <option value="">Loading your projects…</option>
            ) : null}
            {!projectsLoading && projects.length === 0 ? (
              <option value="">No available projects</option>
            ) : null}
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </Select>
          <FieldHint id="equipment-project-hint">
            Only projects owned by you and not archived are listed.
          </FieldHint>
          {projectsError && (
            <div role="alert">
              <FieldError id="equipment-project-error">{projectsError}</FieldError>
            </div>
          )}
          {noProjects && (
            <p
              id="equipment-project-empty"
              className={`mt-2 text-sm ${TONE_TEXT.warning}`}
            >
              Create or activate a project before assigning equipment.
            </p>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Checkout Date"
            htmlFor="equipment-checkout-date"
            hint="Leave blank to use today."
            hintId="equipment-checkout-date-hint"
          >
            <Input
              id="equipment-checkout-date"
              type="date"
              value={checkoutDate}
              max={getTodayKualaLumpur()}
              onChange={(event) => setCheckoutDate(event.target.value)}
              disabled={submitting}
              aria-describedby="equipment-checkout-date-hint"
            />
          </Field>
          <Field
            label="Expected Return Date"
            htmlFor="equipment-return-date"
            hint="Optional."
            hintId="equipment-return-date-hint"
          >
            <Input
              id="equipment-return-date"
              type="date"
              min={checkoutDate || getTodayKualaLumpur()}
              value={expectedReturnDate}
              onChange={(event) => setExpectedReturnDate(event.target.value)}
              disabled={submitting}
              aria-describedby="equipment-return-date-hint"
            />
          </Field>
        </div>

        {(validationError || submitError) && (
          <Message tone="error">{validationError || submitError}</Message>
        )}

        <div className={dialogClasses.footer}>
          <Button variant="secondary" onClick={close} disabled={submitting}>
            Cancel
          </Button>
          <Button
            type="submit"
            loading={submitting}
            disabled={
              projectsLoading || projects.length === 0 || Boolean(projectsError)
            }
          >
            {submitting ? 'Assigning…' : 'Confirm Assignment'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
