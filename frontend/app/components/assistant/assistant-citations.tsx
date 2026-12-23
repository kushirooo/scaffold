'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { fetchAttachment } from '@/services/attachmentService';
import { getMockAssistantReceiptBlob } from '@/services/assistantMockService';
import { getMockPolicyImageBlob } from '@/services/policyMockService';
import { isUs12DemoMode } from '@/services/us12ServiceMode';
import type { AssistantCitation } from '@/types/assistant';
import type { SystemRole } from '@/types/auth';
import { getAssistantCitationDestination } from '@/lib/assistant-citations';

interface AssistantCitationsProps {
  citations: AssistantCitation[];
  role: SystemRole;
}

interface OpenedAttachment {
  citation: AssistantCitation;
  blob: Blob;
  url: string;
}

export default function AssistantCitations({ citations, role }: AssistantCitationsProps) {
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [opened, setOpened] = useState<OpenedAttachment | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!opened) return;
    return () => URL.revokeObjectURL(opened.url);
  }, [opened]);

  const openAttachment = async (citation: AssistantCitation, attachmentId: string) => {
    setLoadingId(citation.id);
    setError(null);
    try {
      const blob = isUs12DemoMode()
        ? citation.type === 'POLICY_IMAGE' && citation.policyId
          ? await getMockPolicyImageBlob(citation.policyId, attachmentId, role)
          : await getMockAssistantReceiptBlob(attachmentId, role)
        : await fetchAttachment(attachmentId);
      const url = URL.createObjectURL(blob);
      setOpened({ citation, blob, url });
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : 'The source file could not be opened.');
    } finally {
      setLoadingId(null);
    }
  };

  const visibleCitations = citations.filter((citation) => {
    if (role === 'WORKER' && ['BUDGET', 'EXPENSE', 'RECEIPT'].includes(citation.type)) return false;
    if (role === 'ADMIN' && ['PROJECT', 'TASK', 'MILESTONE', 'DELAY_LOG', 'BUDGET', 'EXPENSE', 'RECEIPT', 'ADMIN_REPLY'].includes(citation.type)) return false;
    return true;
  });
  if (visibleCitations.length === 0) return null;

  return (
    <div className="mt-3 border-t border-slate-200 pt-2">
      <p className="text-xs font-semibold text-text-muted">Sources</p>
      <ul className="mt-1 flex flex-wrap gap-1.5">
        {visibleCitations.map((citation) => {
          const destination = getAssistantCitationDestination(citation, role);
          const itemClass = 'inline-flex min-h-8 items-center rounded-full border border-border-default bg-white px-2.5 py-1 text-left text-xs text-brand-navy hover:border-brand-navy hover:bg-sky-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy';
          if (!destination) {
            return <li key={`${citation.type}-${citation.id}`}><span className="inline-flex min-h-8 items-center rounded-full border border-border-default bg-section-alt px-2.5 py-1 text-xs text-text-muted" title="This citation is missing a required identifier">{citation.label} · Source unavailable</span></li>;
          }
          if (destination.kind === 'route') {
            return <li key={`${citation.type}-${citation.id}`}><Link href={destination.href} className={itemClass}>{citation.label} <span className="ml-1" aria-hidden="true">↗</span></Link></li>;
          }
          return (
            <li key={`${citation.type}-${citation.id}`} className="flex flex-wrap items-center gap-1">
              {destination.policyHref && <Link href={destination.policyHref} className={itemClass}>{citation.label} · Policy <span className="ml-1" aria-hidden="true">↗</span></Link>}
              <button type="button" onClick={() => void openAttachment(citation, destination.attachmentId)} disabled={loadingId === citation.id} className={`${itemClass} disabled:cursor-wait disabled:opacity-60`}>
                {loadingId === citation.id ? 'Loading file…' : destination.policyHref ? 'View image' : citation.label}
              </button>
            </li>
          );
        })}
      </ul>

      {error && <p className="mt-2 rounded-lg border border-danger/30 bg-danger-subtle px-3 py-2 text-xs text-danger-text" role="alert">{error}</p>}

      {opened && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) setOpened(null); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="assistant-file-title" className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <header className="flex items-center justify-between gap-3 border-b border-border-default px-4 py-3 sm:px-6">
              <h2 id="assistant-file-title" className="truncate text-sm font-semibold text-text-primary">{opened.citation.label}</h2>
              <div className="flex shrink-0 items-center gap-2">
                <a href={opened.url} download className="inline-flex min-h-10 items-center rounded-lg border border-border-default px-3 text-sm font-medium text-text-secondary hover:bg-section-alt">Download</a>
                <button type="button" onClick={() => setOpened(null)} className="inline-flex min-h-10 items-center rounded-lg bg-brand-navy px-3 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy">Close</button>
              </div>
            </header>
            <div className="min-h-48 overflow-auto bg-slate-100 p-3 sm:p-5">
              {opened.blob.type.startsWith('image/') ? <div className="relative mx-auto h-[72vh] w-full"><Image src={opened.url} alt={opened.citation.label} fill unoptimized sizes="100vw" className="object-contain" /></div> : opened.blob.type === 'application/pdf' ? <iframe src={opened.url} title={opened.citation.label} className="h-[72vh] w-full rounded-lg bg-white" /> : <p className="rounded-xl bg-white p-5 text-sm text-text-secondary">Preview is unavailable for this file type. Use Download to open it.</p>}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

