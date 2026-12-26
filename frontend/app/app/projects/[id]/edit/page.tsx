'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import ProjectManagerGuard from '@/components/project-manager-guard';
import {
  BackLink,
  Button,
  Card,
  Field,
  Input,
  Message,
  PageHeader,
  Select,
  SkeletonBlock,
  Textarea,
  buttonClasses,
  pageContainerClasses,
} from '@/components/ui';
import { ProjectStatus } from '@/types/project';
import { fetchProject, updateProject } from '@/services/projectService';
import { toProjectApiError, type ProjectApiError } from '@/lib/projects';

function EditProjectPageContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const router = useRouter();
  const [projectId, setProjectId] = useState<string>('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [budget, setBudget] = useState('');
  const [status, setStatus] = useState<ProjectStatus>('Active');
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<ProjectApiError | null>(null);

  useEffect(() => {
    Promise.resolve(params).then((resolvedParams) => {
      setProjectId(resolvedParams.id);
    });
  }, [params]);

  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;

    const load = async () => {
      try {
        const current = await fetchProject(projectId);
        if (cancelled) return;
        setLoadError(null);
        setName(current.name);
        setDescription(current.description);
        setStartDate(current.startDate);
        setEndDate(current.endDate);
        setBudget(String(current.budget ?? ''));
        setStatus(current.status);
      } catch (err) {
        console.error(err);
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Unable to load project.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setFormError(null);

    try {
      await updateProject(projectId, {
        name,
        description,
        startDate,
        endDate,
        budget: Number(budget),
        status,
      });
      router.push('/projects');
    } catch (err) {
      console.error(err);
      setFormError(toProjectApiError(err, 'Failed to update project.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) {
    return (
      <main className={pageContainerClasses}>
        <div className="mx-auto max-w-3xl">
          <SkeletonBlock label="Loading project details…" lines={6} />
        </div>
      </main>
    );
  }

  if (loadError && !name) {
    return (
      <main className={pageContainerClasses}>
        <div className="mx-auto max-w-3xl space-y-4">
          <Message tone="error">{loadError}</Message>
          <BackLink href="/projects">Back to Projects</BackLink>
        </div>
      </main>
    );
  }

  return (
    <main className={pageContainerClasses}>
      <div className="mx-auto max-w-3xl">
        <PageHeader
          back={<BackLink href="/projects">Back to Projects</BackLink>}
          title="Edit Project"
          description="Update the timeline, status or details."
        />
        <Card>
          <form onSubmit={handleSubmit} className="space-y-6">
            {formError && (
              <Message tone="error">
                {formError.details.length > 0 ? (
                  <ul className="list-disc space-y-1 pl-5">
                    {formError.details.map((detail, index) => (
                      <li key={`${index}-${detail}`}>{detail}</li>
                    ))}
                  </ul>
                ) : (
                  <p>{formError.message}</p>
                )}
              </Message>
            )}

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <Field label="Project Name" htmlFor="project-name" required className="md:col-span-2">
                <Input
                  id="project-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </Field>

              <Field label="Start Date" htmlFor="project-start-date" required>
                <Input
                  id="project-start-date"
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="font-mono"
                />
              </Field>

              <Field label="End Date" htmlFor="project-end-date" required>
                <Input
                  id="project-end-date"
                  type="date"
                  required
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="font-mono"
                />
              </Field>

              <Field label="Budget (RM)" htmlFor="project-budget" required>
                <Input
                  id="project-budget"
                  type="number"
                  inputMode="decimal"
                  required
                  min="0"
                  step="0.01"
                  placeholder="0.00"
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  className="font-mono tabular-nums"
                />
              </Field>

              <Field label="Status" htmlFor="project-status">
                <Select
                  id="project-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                >
                  <option value="Active">Active</option>
                  <option value="On Hold">On Hold</option>
                  <option value="Completed">Completed</option>
                </Select>
              </Field>

              <Field label="Description" htmlFor="project-description" required className="md:col-span-2">
                <Textarea
                  id="project-description"
                  required
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </Field>
            </div>

            <div className="flex flex-wrap justify-end gap-3 border-t border-divider pt-6">
              <Link href="/projects" className={buttonClasses({ variant: 'secondary' })}>
                Cancel
              </Link>
              <Button type="submit" loading={isSubmitting}>
                {isSubmitting ? 'Saving…' : 'Save Changes'}
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </main>
  );
}

export default function EditProjectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <ProjectManagerGuard>
      <EditProjectPageContent params={params} />
    </ProjectManagerGuard>
  );
}