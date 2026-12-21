'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useSession } from '@/components/session-provider';
import PolicyBody from '@/components/policies/policy-body';
import PolicyImageGallery from '@/components/policies/policy-image-gallery';
import { getPolicyService, isUs12DemoMode } from '@/services/us12ServiceMode';
import type { Policy, PolicyCategory, PolicyImage, PolicyStatus } from '@/types/policy';
import type { SystemRole } from '@/types/auth';

const CATEGORY_LABELS: Record<PolicyCategory, string> = {
  SAFETY: 'Safety',
  QUALITY: 'Quality',
  HR: 'People & HR',
  FINANCE: 'Finance',
  PROJECT_DELIVERY: 'Project delivery',
  GENERAL: 'General',
};

function formatDate(value: string | null): string {
  if (!value) return 'Not published';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'long', day: 'numeric' }).format(date);
}

export default function PolicyDetail() {
  const { policyId } = useParams<{ policyId: string }>();
  const { user } = useSession();
  const role: SystemRole | undefined = user?.role;
  const canRead = role === 'PROJECT_MANAGER' || role === 'WORKER' || role === 'ADMIN';
  const policyService = useMemo(() => role ? getPolicyService(role) : null, [role]);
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

  const handleImagesChange = (images: PolicyImage[]) => {
    setPolicy((current) => current ? { ...current, images, updatedAt: new Date().toISOString(), updatedByName: 'Demo Admin' } : current);
  };

  if (!canRead) {
    return <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-6 text-center"><h1 className="text-2xl font-semibold text-text-primary">Policy Library unavailable</h1><p className="mt-3 text-sm text-text-secondary">Policy Library is available to Project Managers, Workers, and Admins.</p><Link href="/dashboard" className="mt-6 inline-flex min-h-11 items-center rounded-lg bg-brand-navy px-5 text-sm font-semibold text-white">Back to dashboard</Link></main>;
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-7 sm:px-6 lg:py-10">
      <Link href="/policies" className="inline-flex min-h-10 items-center gap-2 rounded-lg text-sm font-medium text-brand-navy hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy"><span aria-hidden="true">←</span> Back to Policy Library</Link>
      {loading && <div className="mt-5 rounded-2xl border border-border-default bg-white p-8 text-center text-sm text-text-secondary" role="status"><span className="mr-2 inline-block size-4 animate-spin rounded-full border-2 border-brand-navy/25 border-t-brand-navy align-[-3px] motion-reduce:animate-none" aria-hidden="true"/>Loading policy…</div>}
      {!loading && error && <div className="mt-5 rounded-2xl border border-danger/30 bg-danger-subtle p-5 text-sm text-danger-text" role="alert"><h1 className="font-semibold">Policy unavailable</h1><p className="mt-1">{error}</p></div>}
      {!loading && policy && <article className="mt-5 overflow-hidden rounded-3xl border border-border-default bg-white shadow-card">
        <header className="border-b border-border-default bg-section-alt px-5 py-6 sm:px-8 sm:py-8">
          <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-brand-navy">{CATEGORY_LABELS[policy.category]}</span>{role === 'ADMIN' && <span className={`rounded-full px-3 py-1 text-xs font-semibold ${policy.status === 'PUBLISHED' ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-100 text-amber-900'}`}>{policy.status === 'PUBLISHED' ? 'Published' : 'Draft'}</span>}</div>{role === 'ADMIN' && <div className="flex flex-wrap gap-2"><Link href={`/policies/${encodeURIComponent(policy.id)}/edit`} className="inline-flex min-h-10 items-center rounded-xl border border-border-default bg-white px-4 text-sm font-semibold text-text-secondary hover:bg-section-alt">Edit policy</Link><button type="button" onClick={() => void changeStatus()} disabled={statusBusy} className={`inline-flex min-h-10 items-center rounded-xl px-4 text-sm font-semibold text-white disabled:opacity-60 ${policy.status === 'PUBLISHED' ? 'bg-amber-700 hover:bg-amber-800' : 'bg-brand-navy hover:bg-brand-navy-raised'}`}>{statusBusy ? 'Updating…' : policy.status === 'PUBLISHED' ? 'Unpublish policy' : 'Publish policy'}</button></div>}</div>
          {statusError && <p className="mt-3 rounded-lg border border-danger/30 bg-danger-subtle px-3 py-2 text-sm text-danger-text" role="alert">{statusError}</p>}
          <h1 className="mt-4 text-3xl font-semibold leading-tight text-text-primary sm:text-4xl">{policy.title}</h1>
          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-text-secondary"><p>{policy.status === 'PUBLISHED' ? `Published ${formatDate(policy.publishedAt)}` : 'Not published'}</p><p>Updated {formatDate(policy.updatedAt)}</p><p>Last updated by {policy.updatedByName}</p></div>
        </header>
        <div className="space-y-10 px-5 py-7 sm:px-8 sm:py-9">
          <PolicyBody body={policy.body} />
          <section aria-labelledby="policy-images-heading"><div className="mb-4 flex flex-wrap items-end justify-between gap-2"><div><p className="text-sm font-medium text-brand-navy">Reference material</p><h2 id="policy-images-heading" className="mt-1 text-xl font-semibold text-text-primary">Policy images</h2></div><span className="text-xs text-text-muted">{policy.images.length} {policy.images.length === 1 ? 'image' : 'images'}</span></div><PolicyImageGallery policy={policy} role={role} onImagesChange={handleImagesChange} /></section>
        </div>
        <footer className="border-t border-border-default px-5 py-4 text-xs text-text-muted sm:px-8"><p>Created by {policy.createdByName} · Created {formatDate(policy.createdAt)}</p>{isUs12DemoMode() && <p className="mt-1">Demo policy content and image previews are sample data.</p>}</footer>
      </article>}
    </main>
  );
}

