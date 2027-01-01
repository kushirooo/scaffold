'use client';

import { useCallback, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CircleCheck, MailMinus } from 'lucide-react';
import { Button, Message, SkeletonBlock, linkClasses } from '@/components/ui';
import { useEmailData } from '@/hooks/use-email-data';
import { ApiError } from '@/lib/api';
import { checkUnsubscribeLink, unsubscribe } from '@/services/emailNotificationService';

function InvalidLink() {
  return (
    <>
      <h1 className="text-xl font-semibold">This unsubscribe link is not valid.</h1>
      <p className="mt-3 text-sm text-muted">Open the link in your latest MARS email or sign in to change your settings.</p>
    </>
  );
}

export default function Unsubscribe() {
  const tokens = useSearchParams().getAll('token');
  const token = tokens.length === 1 ? tokens[0].trim() : '';
  return (
    <>
      {token ? <ConfirmUnsubscribe key={token} token={token} /> : <InvalidLink />}
      <p className="mt-6 border-t border-edge pt-4 text-sm">
        <Link href="/settings/notifications" className={linkClasses}>Manage notification settings</Link>
      </p>
    </>
  );
}

function isInvalid(error: unknown) {
  return error instanceof ApiError && error.code === 'INVALID_UNSUBSCRIBE_LINK';
}

function failureMessage(error: unknown) {
  return error instanceof ApiError && error.status === 429
    ? 'Too many requests. Try again in a minute.'
    : 'Unable to process this link. Please try again.';
}

function ConfirmUnsubscribe({ token }: { token: string }) {
  const check = useCallback(() => checkUnsubscribeLink(token), [token]);
  const { data, error, reload } = useEmailData(check);
  const [pending, setPending] = useState<'topic' | 'all' | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [message, setMessage] = useState('');

  async function confirm(all: boolean) {
    if (pending) return;
    setPending(all ? 'all' : 'topic');
    setFailure(null);
    try {
      const result = await unsubscribe(token, all);
      setMessage(result.message);
    } catch (err) {
      setFailure(err);
    } finally {
      setPending(null);
    }
  }

  if (isInvalid(error) || isInvalid(failure)) return <InvalidLink />;
  if (error) {
    return (
      <>
        <h1 className="mb-4 text-xl font-semibold">Unable to check your link</h1>
        <Message>{failureMessage(error)}</Message>
        <Button variant="secondary" className="mt-4" onClick={reload}>Try again</Button>
      </>
    );
  }
  if (!data) return <SkeletonBlock label="Checking unsubscribe link…" />;

  return (
    <div className="space-y-4">
      {message ? (
        <div role="status">
          <CircleCheck className="mx-auto mb-4 size-10 text-success-dot" aria-hidden="true" />
          <h1 className="text-xl font-semibold">Unsubscribed</h1>
          <p className="mt-2">{message}</p>
        </div>
      ) : (
        <>
          <MailMinus className="mx-auto size-10 text-brand-navy" aria-hidden="true" />
          <h1 className="text-xl font-semibold">Unsubscribe from {data.label} emails?</h1>
          <p className="text-sm text-muted">
            {data.enabled ? 'These emails go to ' : 'These emails are already off for '}
            <strong className="font-medium text-ink">{data.email}</strong>.
          </p>
          {failure !== null && <Message>{failureMessage(failure)}</Message>}
          <div className="mx-auto flex max-w-xs flex-col gap-3">
            {data.enabled && (
              <Button disabled={!!pending} loading={pending === 'topic'} onClick={() => void confirm(false)}>
                Unsubscribe
              </Button>
            )}
            <Button variant="secondary" disabled={!!pending} loading={pending === 'all'} onClick={() => void confirm(true)}>
              Turn off all MARS emails
            </Button>
          </div>
        </>
      )}
      <p className="text-sm text-muted">Account emails such as password resets will still arrive.</p>
    </div>
  );
}
