'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSession } from '@/components/session-provider';
import { getPolicyService, isUs12DemoMode } from '@/services/us12ServiceMode';
import type { PolicyCategory, PolicyListItem, PolicyStatus } from '@/types/policy';
import type { SystemRole } from '@/types/auth';

const CATEGORIES: { value: PolicyCategory; label: string }[] = [
  { value: 'SAFETY', label: 'Safety' },
  { value: 'QUALITY', label: 'Quality' },
  { value: 'HR', label: 'People & HR' },
  { value: 'FINANCE', label: 'Finance' },
  { value: 'PROJECT_DELIVERY', label: 'Project delivery' },
  { value: 'GENERAL', label: 'General' },
];

function formatDate(value: string | null): string {
  if (!value) return 'Not published';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric' }).format(date);
}

function categoryLabel(category: PolicyCategory): string {
  return CATEGORIES.find((item) => item.value === category)?.label ?? category;
}

export default function PolicyLibrary() {
  const { user } = useSession();
  const role: SystemRole | undefined = user?.role;
  const canRead = role === 'PROJECT_MANAGER' || role === 'WORKER' || role === 'ADMIN';
  const policyService = useMemo(() => role ? getPolicyService(role) : null, [role]);
  const [policies, setPolicies] = useState<PolicyListItem[]>([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<PolicyCategory | ''>('');
  const [status, setStatus] = useState<PolicyStatus | ''>('');
  const [loading, setLoading] = useState(true);
  const [searchPending, setSearchPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!role || !canRead || !policyService) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      const normalizedSearch = search.trim();
      if (normalizedSearch.length === 1) {
        setPolicies([]);
        setLoading(false);
        setSearchPending(false);
        setError(null);
        return;
      }
      setSearchPending(false);
      setError(null);
      try {
        const results = await policyService.listPolicies({
          ...(normalizedSearch ? { search: normalizedSearch } : {}),
          ...(category ? { category } : {}),
          ...(role === 'ADMIN' && status ? { status } : {}),
        });
        if (active) setPolicies(results);
      } catch (failure: unknown) {
        if (active) setError(failure instanceof Error ? failure.message : 'Policies could not be loaded.');
      } finally {
        if (active) setLoading(false);
      }
    }, search ? 240 : 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [role, canRead, policyService, search, category, status]);

  if (!canRead) {
    return <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-6 text-center"><h1 className="text-2xl font-semibold text-text-primary">Policy Library unavailable</h1><p className="mt-3 text-sm text-text-secondary">Policies are available to Project Managers, Workers, and Admins.</p><Link href="/dashboard" className="mt-6 inline-flex min-h-11 items-center rounded-lg bg-brand-navy px-5 text-sm font-semibold text-white">Back to dashboard</Link></main>;
  }

  const publicOnly = role !== 'ADMIN';
  const isBusy = loading || searchPending;
  const noResults = search.trim().length >= 2 && !isBusy && !error && policies.length === 0;

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-7 sm:px-6 lg:py-10">
      <header className="mb-6">
        <p className="text-sm font-medium text-brand-navy">Company guidance</p>
        <div className="mt-1 flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-3xl font-semibold text-text-primary">Policy Library</h1><p className="mt-2 max-w-2xl text-sm text-text-secondary">Browse approved policies and guidance for project work.</p></div><div className="flex items-center gap-2"><span className="rounded-full bg-section-alt px-3 py-1.5 text-xs font-semibold text-text-secondary">{publicOnly ? 'Published policies' : 'Admin view'}</span>{role === 'ADMIN' && <Link href="/policies/new" className="inline-flex min-h-10 items-center rounded-xl bg-brand-navy px-4 text-sm font-semibold text-white hover:bg-brand-navy-raised">Create policy <span className="ml-2" aria-hidden="true">+</span></Link>}</div></div>
      </header>

      {isUs12DemoMode() && <aside className="mb-5 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-950"><span className="font-semibold">Demo data.</span> These policy examples and images are predefined samples.</aside>}

      <section aria-label="Policy filters" className={`mb-5 grid gap-3 rounded-2xl border border-border-default bg-white p-4 shadow-card ${role === 'ADMIN' ? 'sm:grid-cols-[minmax(0,1fr)_13rem_12rem]' : 'sm:grid-cols-[minmax(0,1fr)_15rem]'}`}>
        <div><label htmlFor="policy-search" className="mb-1.5 block text-sm font-semibold text-text-primary">Search policies</label><input id="policy-search" type="search" value={search} maxLength={100} onChange={(event) => { const next = event.target.value.slice(0, 100); setSearch(next); setSearchPending(next.trim().length >= 2); }} placeholder="Search title or policy text…" className="min-h-11 w-full rounded-xl border border-border-default px-3 text-sm text-text-primary placeholder:text-text-placeholder focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy"/><p className="mt-1 text-xs text-text-muted">Search uses 2–100 characters.</p></div>
        <div><label htmlFor="policy-category" className="mb-1.5 block text-sm font-semibold text-text-primary">Category</label><select id="policy-category" value={category} onChange={(event) => { setCategory(event.target.value as PolicyCategory | ''); setLoading(true); }} className="min-h-11 w-full rounded-xl border border-border-default bg-white px-3 text-sm text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy"><option value="">All categories</option>{CATEGORIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></div>
        {role === 'ADMIN' && <div><label htmlFor="policy-status" className="mb-1.5 block text-sm font-semibold text-text-primary">Status</label><select id="policy-status" value={status} onChange={(event) => { setStatus(event.target.value as PolicyStatus | ''); setLoading(true); }} className="min-h-11 w-full rounded-xl border border-border-default bg-white px-3 text-sm text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy"><option value="">All statuses</option><option value="DRAFT">Draft</option><option value="PUBLISHED">Published</option></select></div>}
      </section>

      {search.trim().length === 1 && <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950" role="status">Enter at least 2 characters to search.</p>}
      {error && !isBusy && <div className="rounded-xl border border-danger/30 bg-danger-subtle p-4 text-sm text-danger-text" role="alert">{error}</div>}
      {isBusy && <div className="rounded-2xl border border-border-default bg-white p-8 text-center text-sm text-text-secondary" role="status"><span className="mr-2 inline-block size-4 animate-spin rounded-full border-2 border-brand-navy/25 border-t-brand-navy align-[-3px] motion-reduce:animate-none" aria-hidden="true"/>Loading policies…</div>}
      {!isBusy && !error && noResults && <div className="rounded-2xl border border-border-default bg-white p-8 text-center"><h2 className="font-semibold text-text-primary">No matching policies</h2><p className="mt-1 text-sm text-text-secondary">Try another word or category.</p></div>}
      {!isBusy && !error && !noResults && search.trim().length !== 1 && policies.length === 0 && <div className="rounded-2xl border border-border-default bg-white p-8 text-center"><h2 className="font-semibold text-text-primary">No policies available</h2><p className="mt-1 text-sm text-text-secondary">There are no policies in this category yet.</p></div>}

      {!isBusy && !error && policies.length > 0 && <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{policies.map((policy) => <li key={policy.id}><article className="flex h-full flex-col rounded-2xl border border-border-default bg-white p-5 shadow-card transition-shadow hover:shadow-lg"><div className="flex flex-wrap items-center justify-between gap-2"><span className="rounded-full bg-section-alt px-3 py-1 text-xs font-semibold text-brand-navy">{categoryLabel(policy.category)}</span>{role === 'ADMIN' && <span className={`rounded-full px-3 py-1 text-xs font-semibold ${policy.status === 'PUBLISHED' ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-900'}`}>{policy.status === 'PUBLISHED' ? 'Published' : 'Draft'}</span>}</div><h2 className="mt-4 text-lg font-semibold leading-6 text-text-primary">{policy.title}</h2><p className="mt-2 flex-1 whitespace-pre-wrap text-sm leading-6 text-text-secondary">{policy.excerpt}</p><div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border-default pt-3 text-xs text-text-muted"><span>{policy.imageCount === 1 ? '1 image' : `${policy.imageCount} images`}</span><span>{policy.status === 'PUBLISHED' ? `Published ${formatDate(policy.publishedAt)}` : `Updated ${formatDate(policy.updatedAt)}`}</span></div><div className={`mt-4 grid gap-2 ${role === 'ADMIN' ? 'grid-cols-2' : 'grid-cols-1'}`}><Link href={`/policies/${encodeURIComponent(policy.id)}`} className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand-navy px-4 text-sm font-semibold text-white hover:bg-brand-navy-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy">Read policy</Link>{role === 'ADMIN' && <Link href={`/policies/${encodeURIComponent(policy.id)}/edit`} className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border-default px-4 text-sm font-semibold text-text-secondary hover:bg-section-alt focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy">Edit</Link>}</div></article></li>)}</ul>}
    </main>
  );
}

