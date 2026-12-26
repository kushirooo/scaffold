'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Pencil } from 'lucide-react';
import { useSession } from '@/components/session-provider';
import PolicyBody from '@/components/policies/policy-body';
import PolicyImageGallery from '@/components/policies/policy-image-gallery';
import { PolicyCategoryBadge, PolicyStatusBadge } from '@/components/policies/policy-library';
import {
  BackLink,
  Button,
  Card,
  EmptyState,
  Message,
  PageHeader,
  SkeletonBlock,
  buttonClasses,
  pageContainerClasses,
} from '@/components/ui';
import { formatDate } from '@/lib/format';
import { apiPolicyService } from '@/services/policyService';
import type { Policy, PolicyStatus } from '@/types/policy';
import type { SystemRole } from '@/types/auth';

const when = (value: string | null) => formatDate(value, 'Not published');

export default function PolicyDetail() {
  const { policyId } = useParams<{ policyId: string }>();
  const { user } = useSession();
  const role: SystemRole | undefined = user?.role;
  const canRead = role === 'PROJECT_MANAGER' || role === 'WORKER' || role === 'ADMIN';
  const policyService = role ? apiPolicyService : null;
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  useEffect(() => {
    if (!role || !canRead || !policyService) return;
    let active = true;
    void policyService.getPolicy(policyId)
      .then((result) => { if (active) setPolicy(result); })
      .catch((failure: unknown) => { if (active) setError(failure instanceof Error ? failure.message : 'This policy could not be loaded.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [policyId, role, canRead, policyService]);

  const changeStatus = async () => {
    if (!policy || role !== 'ADMIN') return;
    const nextStatus: PolicyStatus = policy.status === 'PUBLISHED' ? 'DRAFT' : 'PUBLISHED';
    setStatusBusy(true);
    setStatusError(null);
    try {
      setPolicy(await policyService!.updatePolicy(policy.id, { status: nextStatus }));
    } catch (failure: unknown) {
      setStatusError(failure instanceof Error ? failure.message : 'Policy status could not be changed.');
    } finally {
      setStatusBusy(false);
    }
  };

  const handleImagesChange = async () => {
    if (!policyService) return;
    try {
      setPolicy(await policyService.getPolicy(policyId));
      setError(null);
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : 'Policy details could not be refreshed.');
    }
  };

  if (!canRead) {
    return (
      <main className={pageContainerClasses}>
        <EmptyState
          className="mx-auto mt-12 max-w-xl"
          title="Policy Library Unavailable"
          description="Policy Library is available to Project Managers, Workers, and Admins."
          action={<Link href="/dashboard" className={buttonClasses()}>Back to Dashboard</Link>}
        />
      </main>
    );
  }

  const backLink = <BackLink href="/policies">Back to Policies</BackLink>;

  return (
    <main className={pageContainerClasses}>
      <div className="mx-auto max-w-4xl space-y-6">
        {!policy && <div>{backLink}</div>}
        {loading && (
          <Card>
            <SkeletonBlock label="Loading policy…" lines={6} />
          </Card>
        )}
        {!loading && error && !policy && <Message tone="error" title="Policy Unavailable">{error}</Message>}
        {!loading && policy && (
          <article className="space-y-6">
            <PageHeader
              back={backLink}
              title={policy.title}
              description={
                <span className="flex flex-col gap-3">
                  <span className="flex flex-wrap items-center gap-2">
                    <PolicyCategoryBadge category={policy.category} />
                    {role === 'ADMIN' && <PolicyStatusBadge status={policy.status} />}
                  </span>
                  <span className="flex flex-wrap gap-x-4 gap-y-1">
                    <span>{policy.status === 'PUBLISHED' ? <>Published <span className="font-mono">{when(policy.publishedAt)}</span></> : 'Not published'}</span>
                    <span>Updated <span className="font-mono">{when(policy.updatedAt)}</span></span>
                    <span>Last updated by {policy.updatedByName}</span>
                  </span>
                </span>
              }
              actions={role === 'ADMIN' ? (
                <>
                  <Link href={`/policies/${encodeURIComponent(policy.id)}/edit`} className={buttonClasses({ variant: 'secondary' })}>
                    <Pencil aria-hidden="true" />
                    Edit Policy
                  </Link>
                  <Button
                    variant={policy.status === 'PUBLISHED' ? 'secondary' : 'primary'}
                    onClick={() => void changeStatus()}
                    loading={statusBusy}
                  >
                    {statusBusy ? 'Updating…' : policy.status === 'PUBLISHED' ? 'Unpublish Policy' : 'Publish Policy'}
                  </Button>
                </>
              ) : undefined}
            />
            {statusError && <Message tone="error">{statusError}</Message>}
            {error && <Message tone="error">{error}</Message>}

            <Card>
              <PolicyBody body={policy.body} />
            </Card>

            <Card as="section" aria-labelledby="policy-images-heading">
              <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 id="policy-images-heading" className="text-xl font-semibold text-ink">Policy Images</h2>
                  <p className="mt-1 text-sm text-muted">Reference material</p>
                </div>
                <span className="text-xs text-muted">
                  <span className="font-mono">{policy.images.length}</span> {policy.images.length === 1 ? 'image' : 'images'}
                </span>
              </div>
              <PolicyImageGallery policy={policy} role={role} onImagesChange={handleImagesChange} />
            </Card>

            <footer className="text-xs text-muted">
              <p>Created by {policy.createdByName} · Created <span className="font-mono">{when(policy.createdAt)}</span></p>
            </footer>
          </article>
        )}
      </div>
    </main>
  );
}
