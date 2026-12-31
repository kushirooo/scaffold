'use client';

import { useState } from 'react';
import { Button, Dialog, Field, Message, Textarea } from '@/components/ui';
import { describeEscalateFailure } from '@/lib/assistant-ui';
import { apiAssistantService as service } from '@/services/assistantService';
import type { ChatMessage, Escalation } from '@/types/assistant';

interface AssistantEscalationDialogProps {
  message: ChatMessage;
  onClose: () => void;
  onSuccess: (escalation: Escalation) => void;
  onAlreadyEscalated?: () => void | Promise<void>;
}

export default function AssistantEscalationDialog({ message, onClose, onSuccess, onAlreadyEscalated }: AssistantEscalationDialogProps) {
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
      const outcome = describeEscalateFailure(failure);
      setError(outcome.message);
      if (outcome.alreadyEscalated) void onAlreadyEscalated?.();
    } finally {
      setLoading(false);
    }
  };

  return (
    // Sits above the assistant pop-up panel (z-20) and the dialog layer (z-50) when opened from it.
    <div className="relative z-[80]">
      <Dialog
        open
        onClose={() => { if (!loading) onClose(); }}
        closeDisabled={loading}
        titleId="assistant-escalation-title"
        title="Confirm Escalation"
        description="The original question, this assistant answer, and your optional note will be shared with an Admin."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={onClose} disabled={loading}>Cancel</Button>
            <Button onClick={() => void submit()} loading={loading}>{loading ? 'Sending…' : 'Confirm Escalation'}</Button>
          </>
        }
      >
        <blockquote className="border-l-4 border-brand-navy bg-canvas px-4 py-3 text-sm text-body">{message.text}</blockquote>
        <Field
          className="mt-4"
          label={<>Note <span className="font-normal text-muted">(<span className="font-mono">{note.length}/500</span>)</span></>}
          htmlFor="assistant-escalation-note"
        >
          <Textarea id="assistant-escalation-note" value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} rows={3} placeholder="Add context for the Admin…" className="resize-y" />
        </Field>
        {error && <Message tone="error" className="mt-4">{error}</Message>}
      </Dialog>
    </div>
  );
}
