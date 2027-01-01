'use client';

import { useCallback, useState } from 'react';
import { RefreshCw, RotateCcw } from 'lucide-react';
import { Badge, Button, Card, CardHeader, EmptyState, Message, Select, SkeletonRows } from '@/components/ui';
import { useEmailData } from '@/hooks/use-email-data';
import { ApiError } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { fetchEmailDeliveries, retryEmailDelivery } from '@/services/emailNotificationService';
import { EMAIL_STATUS_LABELS, type EmailDelivery, type EmailStatus } from '@/types/email-notifications';

const STATUS_TONE = { FAILED: 'danger', QUEUED: 'info', SENT: 'success' } as const;

export default function EmailDeliveries() {
  const [status, setStatus] = useState<EmailStatus>('FAILED');
  return (
    <Card>
      <CardHeader
        title="Email deliveries"
        description="Review the latest 200 deliveries for the selected status."
        actions={
          <Select
            fieldSize="compact"
            aria-label="Delivery status"
            value={status}
            onChange={(event) => setStatus(event.target.value as EmailStatus)}
          >
            {Object.entries(EMAIL_STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </Select>
        }
      />
      <DeliveryList key={status} status={status} />
    </Card>
  );
}

function DeliveryList({ status }: { status: EmailStatus }) {
  const load = useCallback(() => fetchEmailDeliveries(status), [status]);
  const { data, error, reload, setData } = useEmailData(load);
  const [pending, setPending] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; failed: boolean } | null>(null);

  async function retry(item: EmailDelivery) {
    if (pending || item.status !== 'FAILED') return;
    setPending(item.id);
    setNotice(null);
    try {
      const response = await retryEmailDelivery(item.id);
      setData((rows) => rows?.filter((row) => row.id !== item.id) ?? null);
      setNotice({ text: response.message, failed: false });
    } catch (err) {
      setNotice({ text: err instanceof Error ? err.message : 'Unable to queue this email.', failed: true });
      if (err instanceof ApiError && (err.code === 'DELIVERY_NOT_FAILED' || err.status === 404)) reload();
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-edge pt-3">
        <span className="text-sm text-muted" aria-live="polite">
          {data && `${data.length} ${data.length === 1 ? 'delivery' : 'deliveries'}`}
        </span>
        <Button
          variant="secondary"
          size="compact"
          disabled={!!pending || (!data && !error)}
          icon={<RefreshCw aria-hidden="true" />}
          onClick={() => { setNotice(null); reload(); }}
        >
          Refresh
        </Button>
      </div>
      {notice && <Message tone={notice.failed ? 'error' : 'success'}>{notice.text}</Message>}
      {error ? (
        <Message>{error.message}</Message>
      ) : !data ? (
        <SkeletonRows label="Loading email deliveries…" />
      ) : !data.length ? (
        <EmptyState title="No deliveries with this status." />
      ) : (
        <ul className="divide-y divide-edge">
          {data.map((item) => (
            <li key={item.id} className="grid items-start gap-3 py-4 text-sm wrap-anywhere md:grid-cols-[minmax(0,1fr)_14rem_9rem]">
              <div className="min-w-0 space-y-1">
                <h3 className="font-semibold text-ink">{item.subject}</h3>
                <p>{item.toEmail}</p>
                <p className="text-xs text-muted">Created {formatDateTime(item.createdAt)}</p>
                {item.lastError && <p className="text-danger-text">{item.lastError}</p>}
              </div>
              <div className="space-y-1">
                <Badge tone={STATUS_TONE[item.status]}>{EMAIL_STATUS_LABELS[item.status]}</Badge>
                <p>Attempts: {item.attempts}</p>
                {item.status === 'QUEUED' && <p className="text-xs text-muted">Next attempt {formatDateTime(item.nextAttemptAt)}</p>}
                {item.status === 'SENT' && <p className="text-xs text-muted">Sent {formatDateTime(item.sentAt)}</p>}
              </div>
              {item.status === 'FAILED' && (
                <Button
                  className="justify-self-start md:justify-self-end"
                  variant="secondary"
                  icon={<RotateCcw aria-hidden="true" />}
                  disabled={!!pending}
                  loading={pending === item.id}
                  onClick={() => void retry(item)}
                >
                  Retry
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
