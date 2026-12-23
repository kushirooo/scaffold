'use client';

import { useMemo, useState } from 'react';
import { getAssistantService } from '@/services/us12ServiceMode';
import type { ChatMessage, Escalation } from '@/types/assistant';
import type { SystemRole } from '@/types/auth';

interface AssistantEscalationDialogProps {
  message: ChatMessage;
  role: Extract<SystemRole, 'PROJECT_MANAGER' | 'WORKER'>;
  onClose: () => void;
  onSuccess: (escalation: Escalation) => void;
  onAlreadyEscalated?: () => void | Promise<void>;
}

export default function AssistantEscalationDialog({ message, role, onClose, onSuccess, onAlreadyEscalated }: AssistantEscalationDialogProps) {
  const service = useMemo(() => getAssistantService(role), [role]);
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const escalation = await service.escalateMessage(message.id, { note });
      onSuccess(escalation);
    } catch (failure: unknown) {
      if (failure && typeof failure === 'object' && 'code' in failure && failure.code === 'ALREADY_ESCALATED') {
        setError('This answer has already been escalated.');
        void onAlreadyEscalated?.();
      } else {
        setError(failure instanceof Error ? failure.message : 'The answer could not be escalated.');
      }
    } finally {
      setLoading(false);
    }
  };

  return <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/55 p-4"><section role="dialog" aria-modal="true" aria-labelledby="assistant-escalation-title" className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl sm:p-6"><p className="text-sm font-medium text-brand-navy">Send to an Admin</p><h2 id="assistant-escalation-title" className="mt-1 text-xl font-semibold text-text-primary">Confirm escalation</h2><p className="mt-2 text-sm text-text-secondary">The original question, this assistant answer, and your optional note will be shared with an Admin.</p><blockquote className="mt-4 rounded-xl border-l-4 border-brand-navy bg-section-alt px-4 py-3 text-sm text-text-secondary">{message.text}</blockquote><label htmlFor="assistant-escalation-note" className="mb-1.5 mt-4 block text-sm font-semibold text-text-primary">Optional note <span className="font-normal text-text-muted">({note.length}/500)</span></label><textarea id="assistant-escalation-note" value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} rows={3} placeholder="Add context for the Admin…" className="w-full resize-y rounded-xl border border-border-default px-3 py-2.5 text-sm leading-6 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy" />{error && <p className="mt-3 rounded-lg border border-danger/30 bg-danger-subtle px-3 py-2 text-sm text-danger-text" role="alert">{error}</p>}<div className="mt-5 flex justify-end gap-2"><button type="button" onClick={onClose} disabled={loading} className="min-h-11 rounded-xl border border-border-default px-4 text-sm font-semibold text-text-secondary hover:bg-section-alt">Cancel</button><button type="button" onClick={() => void submit()} disabled={loading} className="min-h-11 rounded-xl bg-brand-navy px-4 text-sm font-semibold text-white hover:bg-brand-navy-raised disabled:opacity-60">{loading ? 'Sending…' : 'Confirm escalation'}</button></div></section></div>;
}
