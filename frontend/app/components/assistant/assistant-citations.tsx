'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowUpRight, Download, FileText, ImageIcon } from 'lucide-react';
import { Dialog, Message, Spinner, buttonClasses } from '@/components/ui';
import { fetchAttachment } from '@/services/attachmentService';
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

/** Compact source chip: pill, 32px, navy text. */
const CHIP =
  'inline-flex h-8 max-w-full items-center gap-1.5 rounded-control border border-outline bg-surface px-3 text-left text-xs font-medium text-brand-navy transition-colors hover:border-brand-navy/40 hover:bg-brand-navy/10 disabled:cursor-wait disabled:opacity-60 [&_svg]:size-4 [&_svg]:shrink-0';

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
      const blob = await fetchAttachment(attachmentId);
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
    <div className="mt-3 border-t border-divider pt-3">
      <p className="text-xs uppercase tracking-caps text-muted">Sources</p>
      <ul className="mt-2 flex flex-wrap gap-2">
        {visibleCitations.map((citation) => {
          const destination = getAssistantCitationDestination(citation, role);
          if (!destination) {
            return (
              <li key={`${citation.type}-${citation.id}`}>
                <span className="inline-flex h-8 items-center rounded-control border border-edge bg-canvas px-3 text-xs text-muted" title="This citation is missing a required identifier">
                  {citation.label} · Source unavailable
                </span>
              </li>
            );
          }
          if (destination.kind === 'info') {
            return (
              <li key={`${citation.type}-${citation.id}`}>
                <span className="inline-flex h-8 max-w-full items-center gap-1.5 rounded-control border border-edge bg-canvas px-3 text-xs font-medium text-ink">
                  <span className="truncate">{citation.label}</span>
                </span>
              </li>
            );
          }
          if (destination.kind === 'route') {
            return (
              <li key={`${citation.type}-${citation.id}`}>
                <Link href={destination.href} className={CHIP}>
                  <span className="truncate">{citation.label}</span>
                  <ArrowUpRight aria-hidden="true" />
                </Link>
              </li>
            );
          }
          return (
            <li key={`${citation.type}-${citation.id}`} className="flex flex-wrap items-center gap-2">
              {destination.policyHref && (
                <Link href={destination.policyHref} className={CHIP}>
                  <span className="truncate">{citation.label} · Policy</span>
                  <ArrowUpRight aria-hidden="true" />
                </Link>
              )}
              <button type="button" onClick={() => void openAttachment(citation, destination.attachmentId)} disabled={loadingId === citation.id} className={CHIP}>
                {loadingId === citation.id ? <Spinner /> : destination.policyHref ? <ImageIcon aria-hidden="true" /> : <FileText aria-hidden="true" />}
                <span className="truncate">{loadingId === citation.id ? 'Loading file…' : destination.policyHref ? 'View Image' : citation.label}</span>
              </button>
            </li>
          );
        })}
      </ul>

      {error && <Message tone="error" className="mt-2">{error}</Message>}

      <Dialog
        open={opened !== null}
        onClose={() => setOpened(null)}
        titleId="assistant-file-title"
        title={opened?.citation.label ?? ''}
        size="lg"
        footer={opened ? (
          <a href={opened.url} download className={buttonClasses({ variant: 'secondary' })}>
            <Download aria-hidden="true" />
            Download
          </a>
        ) : undefined}
      >
        {opened && (
          <div className="min-h-48 overflow-auto rounded-tile bg-canvas p-3">
            {opened.blob.type.startsWith('image/') ? (
              <div className="relative mx-auto h-[60vh] w-full">
                <Image src={opened.url} alt={opened.citation.label} fill unoptimized sizes="100vw" className="object-contain" />
              </div>
            ) : opened.blob.type === 'application/pdf' ? (
              <iframe src={opened.url} title={opened.citation.label} className="h-[60vh] w-full rounded-tile bg-surface" />
            ) : (
              <p className="p-4 text-sm text-body">Preview is unavailable for this file type. Use Download to open it.</p>
            )}
          </div>
        )}
      </Dialog>
    </div>
  );
}
