'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from '@/components/session-provider';
import {
  BackLink,
  Button,
  Card,
  EmptyState,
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
import { apiPolicyService as policyService } from '@/services/policyService';
import { POLICY_CATEGORY_LABELS, type Policy, type PolicyCategory, type PolicyStatus } from '@/types/policy';

const CATEGORIES = Object.entries(POLICY_CATEGORY_LABELS) as [PolicyCategory, string][];

interface PolicyAdminFormProps {
  mode: 'create' | 'edit';
  policyId?: string;
}

function Counter({ value }: { value: string }) {
  return <span className="font-normal text-muted">(<span className="font-mono">{value}</span>)</span>;
}

export default function PolicyAdminForm({ mode, policyId }: PolicyAdminFormProps) {
  const { user } = useSession();
  const router = useRouter();
  const isAdmin = user?.role === 'ADMIN';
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
  }, [mode, policyId, isAdmin]);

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

  if (!isAdmin) {
    return (
      <main className={pageContainerClasses}>
        <EmptyState
          className="mx-auto mt-12 max-w-xl"
          title="Admin Access Required"
          description="Only Admins can create or edit policies."
          action={<Link href="/policies" className={buttonClasses()}>Back to Policies</Link>}
        />
      </main>
    );
  }

  const cancelHref = policy ? `/policies/${encodeURIComponent(policy.id)}` : '/policies';

  return (
    <main className={pageContainerClasses}>
      <div className="mx-auto max-w-4xl">
        <PageHeader
          back={<BackLink href={cancelHref}>{policy ? 'Back to Policy' : 'Back to Policies'}</BackLink>}
          title={mode === 'create' ? 'New Policy' : 'Edit Policy'}
          description={<>Policy body is plain text. Lines starting with <code className="rounded-badge bg-surface px-1.5 font-mono text-xs text-ink">##</code> display as section headings.</>}
        />
        {loading ? (
          <Card>
            <SkeletonBlock label="Loading policy…" lines={6} />
          </Card>
        ) : (
          <div className="space-y-6">
            {error && <Message tone="error">{error}</Message>}
            <Card>
              <form onSubmit={(event) => void submit(event)} className="space-y-6">
                <Field label={<>Title <Counter value={`${title.length}/200`} /></>} htmlFor="policy-title" required>
                  <Input id="policy-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} required />
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Category" htmlFor="policy-form-category">
                    <Select id="policy-form-category" value={category} onChange={(event) => setCategory(event.target.value as PolicyCategory)}>
                      {CATEGORIES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </Select>
                  </Field>
                  <Field label="Status" htmlFor="policy-form-status">
                    <Select id="policy-form-status" value={status} onChange={(event) => setStatus(event.target.value as PolicyStatus)}>
                      <option value="DRAFT">Draft</option>
                      <option value="PUBLISHED">Published</option>
                    </Select>
                  </Field>
                </div>
                <Field
                  label={<>Policy Body <Counter value={`${body.length}/20,000`} /></>}
                  htmlFor="policy-body"
                  required
                  hint="Use plain text only. HTML is shown as text and never executed."
                  hintId="policy-body-hint"
                >
                  <Textarea
                    id="policy-body"
                    value={body}
                    onChange={(event) => setBody(event.target.value)}
                    maxLength={20000}
                    minLength={1}
                    rows={16}
                    required
                    aria-describedby="policy-body-hint"
                    placeholder={'## Scope\nDescribe the policy scope…\n\n## Requirements\nAdd plain-text guidance…'}
                    className="resize-y"
                  />
                </Field>
                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-divider pt-6">
                  <p className="text-xs text-muted">{mode === 'create' ? 'New policies start as Draft unless you choose Published.' : `Editing ${policy?.status === 'PUBLISHED' ? 'a published policy' : 'a draft policy'}.`}</p>
                  <div className="flex flex-wrap items-center gap-3">
                    <Link href={cancelHref} className={buttonClasses({ variant: 'secondary' })}>Cancel</Link>
                    <Button type="submit" loading={saving} disabled={loading}>
                      {saving ? 'Saving…' : status === 'PUBLISHED' ? 'Publish Policy' : 'Save Policy'}
                    </Button>
                  </div>
                </div>
              </form>
            </Card>
          </div>
        )}
      </div>
    </main>
  );
}
