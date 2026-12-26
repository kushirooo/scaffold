'use client';

import { AiNotice } from '@/components/ai/ai-notice';
import { useAiStatus } from '@/hooks/use-ai-status';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus, Search } from 'lucide-react';
import { useSession } from '@/components/session-provider';
import {
  Badge,
  CategoryBadge,
  EmptyState,
  Input,
  ListPanel,
  Message,
  PageHeader,
  Select,
  Skeleton,
  buttonClasses,
  pageContainerClasses,
  tileClasses,
} from '@/components/ui';
import { cx } from '@/lib/cx';
import { formatDate } from '@/lib/format';
import { CATEGORY_BADGE, POLICY_STATUS_TONE } from '@/lib/tones';
import { apiPolicyService } from '@/services/policyService';
import { POLICY_CATEGORY_LABELS, type PolicyCategory, type PolicyListItem, type PolicyStatus } from '@/types/policy';
import type { SystemRole } from '@/types/auth';

const CATEGORIES = Object.entries(POLICY_CATEGORY_LABELS) as [PolicyCategory, string][];

/** Stable categorical colour per policy category (CATEGORY_BADGE index). */
const CATEGORY_INDEX: Record<PolicyCategory, number> = {
  SAFETY: 0,
  QUALITY: 1,
  HR: 2,
  FINANCE: 3,
  PROJECT_DELIVERY: 4,
  GENERAL: 5,
};

export function PolicyCategoryBadge({ category }: { category: PolicyCategory }) {
  return <CategoryBadge classes={CATEGORY_BADGE[CATEGORY_INDEX[category]]}>{POLICY_CATEGORY_LABELS[category]}</CategoryBadge>;
}

export function PolicyStatusBadge({ status }: { status: PolicyStatus }) {
  return <Badge tone={POLICY_STATUS_TONE[status]}>{status === 'PUBLISHED' ? 'Published' : 'Draft'}</Badge>;
}

function AdminAvailabilityNotice() {
  const { status } = useAiStatus();
  return <AiNotice status={status} feature="ADMIN" />;
}

export default function PolicyLibrary() {
  const { user } = useSession();
  const role: SystemRole | undefined = user?.role;
  const canRead = role === 'PROJECT_MANAGER' || role === 'WORKER' || role === 'ADMIN';
  const policyService = role ? apiPolicyService : null;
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
    return (
      <main className={pageContainerClasses}>
        <EmptyState
          className="mx-auto mt-12 max-w-xl"
          title="Policy Library Unavailable"
          description="Policies are available to Project Managers, Workers, and Admins."
          action={<Link href="/dashboard" className={buttonClasses()}>Back to Dashboard</Link>}
        />
      </main>
    );
  }

  const publicOnly = role !== 'ADMIN';
  const isAdmin = role === 'ADMIN';
  const isBusy = loading || searchPending;
  const noResults = search.trim().length >= 2 && !isBusy && !error && policies.length === 0;

  const countLine = isBusy
    ? 'Loading policies…'
    : `${policies.length} ${policies.length === 1 ? 'policy' : 'policies'}${publicOnly ? ' published' : ''}`;

  return (
    <main className={cx(pageContainerClasses, 'space-y-4')}>
      {role === 'ADMIN' && <AdminAvailabilityNotice />}
      <PageHeader
        title="Policies"
        description="Browse approved policies and guidance for project work."
        actions={
          <>
            <Badge tone="neutral" dot={false}>{publicOnly ? 'Published Policies' : 'Admin View'}</Badge>
            {isAdmin && (
              <Link href="/policies/new" className={buttonClasses()}>
                <Plus aria-hidden="true" />
                New Policy
              </Link>
            )}
          </>
        }
      />

      <ListPanel
        title="Policy Library"
        headingId="policy-library-heading"
        description={countLine}
        notes={<p id="policy-search-hint">Search uses 2–100 characters.</p>}
        toolbar={
          <>
            <div className="w-64 max-w-full">
              <label htmlFor="policy-search" className="sr-only">Search policies by title or text</label>
              <div className="relative">
                <Search aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted" />
                <Input
                  id="policy-search"
                  type="search"
                  fieldSize="compact"
                  value={search}
                  maxLength={100}
                  onChange={(event) => { const next = event.target.value.slice(0, 100); setSearch(next); setSearchPending(next.trim().length >= 2); }}
                  placeholder="Search policies…"
                  aria-describedby="policy-search-hint"
                  className="pl-11"
                />
              </div>
            </div>
            <div>
              <label htmlFor="policy-category" className="sr-only">Category</label>
              <Select id="policy-category" fieldSize="compact" wrapperClassName="w-48" value={category} onChange={(event) => { setCategory(event.target.value as PolicyCategory | ''); setLoading(true); }}>
                <option value="">All categories</option>
                {CATEGORIES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </Select>
            </div>
            {isAdmin && (
              <div>
                <label htmlFor="policy-status" className="sr-only">Status</label>
                <Select id="policy-status" fieldSize="compact" wrapperClassName="w-44" value={status} onChange={(event) => { setStatus(event.target.value as PolicyStatus | ''); setLoading(true); }}>
                  <option value="">All statuses</option>
                  <option value="DRAFT">Draft</option>
                  <option value="PUBLISHED">Published</option>
                </Select>
              </div>
            )}
          </>
        }
      >
        <div className="space-y-4">
          {search.trim().length === 1 && <Message tone="warning" role="status">Enter at least 2 characters to search.</Message>}
          {error && !isBusy && <Message tone="error">{error}</Message>}
          {isBusy && (
            <div role="status" aria-live="polite">
              <span className="sr-only">Loading policies…</span>
              <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" aria-hidden="true">
                {[0, 1, 2].map((index) => (
                  <li key={index} className={tileClasses({ className: 'space-y-4' })}>
                    <Skeleton className="h-6 w-24" />
                    <Skeleton className="h-5 w-3/4" />
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-5/6" />
                    <Skeleton className="h-9 w-full" />
                  </li>
                ))}
              </ul>
            </div>
          )}
          {!isBusy && !error && noResults && <EmptyState title="No Matching Policies" description="Try another word or category." />}
          {!isBusy && !error && !noResults && search.trim().length !== 1 && policies.length === 0 && (
            <EmptyState
              title="No Policies Available"
              description="There are no policies in this category yet."
              action={isAdmin ? (
                <Link href="/policies/new" className={buttonClasses()}>
                  <Plus aria-hidden="true" />
                  New Policy
                </Link>
              ) : undefined}
            />
          )}

          {!isBusy && !error && policies.length > 0 && (
            <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {policies.map((policy) => (
                <li key={policy.id}>
                  <article className={tileClasses({ className: 'flex h-full flex-col' })}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <PolicyCategoryBadge category={policy.category} />
                      {isAdmin && <PolicyStatusBadge status={policy.status} />}
                    </div>
                    <h3 className="mt-4 text-lg font-semibold text-ink">{policy.title}</h3>
                    <p className="mt-2 flex-1 whitespace-pre-wrap text-sm leading-normal text-body">{policy.excerpt}</p>
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-edge pt-3 text-xs text-muted">
                      <span>{policy.imageCount === 1 ? '1 image' : `${policy.imageCount} images`}</span>
                      <span>
                        {policy.status === 'PUBLISHED' ? 'Published ' : 'Updated '}
                        <span className="font-mono">{formatDate(policy.status === 'PUBLISHED' ? policy.publishedAt : policy.updatedAt, 'Not published')}</span>
                      </span>
                    </div>
                    <div className={cx('mt-4 grid gap-3', isAdmin ? 'grid-cols-2' : 'grid-cols-1')}>
                      <Link href={`/policies/${encodeURIComponent(policy.id)}`} className={buttonClasses({ size: 'compact' })}>Read Policy</Link>
                      {isAdmin && <Link href={`/policies/${encodeURIComponent(policy.id)}/edit`} className={buttonClasses({ variant: 'secondary', size: 'compact' })}>Edit</Link>}
                    </div>
                  </article>
                </li>
              ))}
            </ul>
          )}
        </div>
      </ListPanel>
    </main>
  );
}
