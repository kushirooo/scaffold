'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from '@/components/session-provider';
import { getPolicyService } from '@/services/us12ServiceMode';
import type { Policy, PolicyCategory, PolicyStatus } from '@/types/policy';

const CATEGORIES: { value: PolicyCategory; label: string }[] = [
  { value: 'SAFETY', label: 'Safety' },
  { value: 'QUALITY', label: 'Quality' },
  { value: 'HR', label: 'People & HR' },
  { value: 'FINANCE', label: 'Finance' },
  { value: 'PROJECT_DELIVERY', label: 'Project delivery' },
  { value: 'GENERAL', label: 'General' },
];

interface PolicyAdminFormProps {
  mode: 'create' | 'edit';
  policyId?: string;
}

export default function PolicyAdminForm({ mode, policyId }: PolicyAdminFormProps) {
  const { user } = useSession();
  const router = useRouter();
  const isAdmin = user?.role === 'ADMIN';
  const policyService = useMemo(() => getPolicyService('ADMIN'), []);
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [loading, setLoading] = useState(mode === 'edit');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<PolicyCategory>('GENERAL');
  const [body, setBody] = useState('');
  const [status, setStatus] = useState<PolicyStatus>('DRAFT');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (mode !== 'edit' || !policyId || !isAdmin) return;
    let active = true;
    void policyService.getPolicy(policyId)
      .then((result) => {
        if (!active) return;
        setPolicy(result);
        setTitle(result.title);
        setCategory(result.category);
        setBody(result.body);
        setStatus(result.status);
      })
      .catch((failure: unknown) => { if (active) setError(failure instanceof Error ? failure.message : 'Policy could not be loaded.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [mode, policyId, isAdmin, policyService]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!title.trim() || title.length > 200) {
      setError('Title must be between 1 and 200 characters.');
      return;
    }
    if (!body.trim() || body.length > 20000) {
      setError('Policy body must be between 1 and 20,000 characters.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const input = { title: title.trim(), category, body, status };
      const saved = mode === 'create'
        ? await policyService.createPolicy(input)
        : await policyService.updatePolicy(policyId!, input);
      setPolicy(saved);
      router.push(`/policies/${encodeURIComponent(saved.id)}`);
      router.refresh();
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : 'Policy could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  if (!isAdmin) return <main className="mx-auto max-w-xl px-6 py-16 text-center"><h1 className="text-2xl font-semibold text-text-primary">Admin access required</h1><p className="mt-2 text-sm text-text-secondary">Only Admins can create or edit policies.</p><Link href="/policies" className="mt-5 inline-flex min-h-11 items-center rounded-lg bg-brand-navy px-5 text-sm font-semibold text-white">Back to policies</Link></main>;

  if (loading) return <main className="mx-auto max-w-4xl px-4 py-10"><p role="status" className="rounded-xl border border-border-default bg-white p-6 text-center text-sm text-text-secondary">Loading policy…</p></main>;

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-7 sm:px-6 lg:py-10">
      <Link href={policy ? `/policies/${encodeURIComponent(policy.id)}` : '/policies'} className="inline-flex min-h-10 items-center text-sm font-medium text-brand-navy hover:underline">← Cancel</Link>
      <header className="mb-5 mt-3"><p className="text-sm font-medium text-brand-navy">Admin policy management</p><h1 className="mt-1 text-3xl font-semibold text-text-primary">{mode === 'create' ? 'Create policy' : 'Edit policy'}</h1><p className="mt-2 text-sm text-text-secondary">Policy body is plain text. Lines starting with <code className="rounded bg-section-alt px-1">## </code> display as section headings.</p></header>
      {error && <p className="mb-4 rounded-xl border border-danger/30 bg-danger-subtle px-4 py-3 text-sm text-danger-text" role="alert">{error}</p>}
      <form onSubmit={(event) => void submit(event)} className="space-y-5 rounded-2xl border border-border-default bg-white p-5 shadow-card sm:p-7">
        <div><label htmlFor="policy-title" className="mb-1.5 block text-sm font-semibold text-text-primary">Title <span className="font-normal text-text-muted">({title.length}/200)</span></label><input id="policy-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} required className="min-h-11 w-full rounded-xl border border-border-default px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy"/></div>
        <div className="grid gap-4 sm:grid-cols-2"><div><label htmlFor="policy-form-category" className="mb-1.5 block text-sm font-semibold text-text-primary">Category</label><select id="policy-form-category" value={category} onChange={(event) => setCategory(event.target.value as PolicyCategory)} className="min-h-11 w-full rounded-xl border border-border-default bg-white px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy">{CATEGORIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></div><div><label htmlFor="policy-form-status" className="mb-1.5 block text-sm font-semibold text-text-primary">Status</label><select id="policy-form-status" value={status} onChange={(event) => setStatus(event.target.value as PolicyStatus)} className="min-h-11 w-full rounded-xl border border-border-default bg-white px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy"><option value="DRAFT">Draft</option><option value="PUBLISHED">Published</option></select></div></div>
        <div><label htmlFor="policy-body" className="mb-1.5 block text-sm font-semibold text-text-primary">Policy body <span className="font-normal text-text-muted">({body.length}/20,000)</span></label><textarea id="policy-body" value={body} onChange={(event) => setBody(event.target.value)} maxLength={20000} minLength={1} rows={16} required placeholder={'## Scope\nDescribe the policy scope…\n\n## Requirements\nAdd plain-text guidance…'} className="min-h-80 w-full resize-y rounded-xl border border-border-default px-3 py-3 font-mono text-sm leading-6 text-text-primary placeholder:text-text-placeholder focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy"/><p className="mt-1 text-xs text-text-muted">Use plain text only. HTML is shown as text and never executed.</p></div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-default pt-4"><p className="text-xs text-text-muted">{mode === 'create' ? 'New policies start as Draft unless you choose Published.' : `Editing ${policy?.status === 'PUBLISHED' ? 'a published policy' : 'a draft policy'}.`}</p><button type="submit" disabled={saving || loading} className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand-navy px-5 text-sm font-semibold text-white hover:bg-brand-navy-raised disabled:cursor-wait disabled:opacity-60">{saving ? 'Saving…' : mode === 'create' ? 'Create policy' : 'Save changes'}</button></div>
      </form>
    </main>
  );
}

