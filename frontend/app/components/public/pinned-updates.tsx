'use client';

import { useState } from 'react';
import { Pin, PinOff } from 'lucide-react';
import { Badge, Button, Card, EmptyState, Message, SkeletonRows } from '@/components/ui';
import { useStakeholderList } from '@/hooks/use-stakeholder-list';
import { ApiError } from '@/lib/api';
import { includeOlderPins, PIN_LIMIT } from '@/lib/stakeholder-updates';
import {
  fetchProgressUpdates,
  fetchPublicUpdates,
  setUpdatePinned,
} from '@/services/stakeholderUpdateService';
import type { PublicProgressUpdate } from '@/types/stakeholder-updates';
import { UpdateSnapshot } from './progress-details';

async function loadUpdates() {
  const recent = await fetchProgressUpdates();
  if (recent.length < 100 || recent.filter((update) => update.isPinned).length === PIN_LIMIT) {
    return recent;
  }
  const publicFeed = await fetchPublicUpdates();
  return includeOlderPins(recent, publicFeed.pinned);
}

export default function PinnedUpdates() {
  const { rows, error, reload, setRows } = useStakeholderList(loadUpdates);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; failed: boolean } | null>(null);
  const pinned = rows?.filter((u) => u.isPinned) ?? [];
  const available = rows?.filter((u) => !u.isPinned) ?? [];
  const full = pinned.length >= PIN_LIMIT;

  async function toggle(update: PublicProgressUpdate) {
    if (busyId || (!update.isPinned && full)) return;
    setBusyId(update.id);
    setNotice(null);
    try {
      const { message, data } = await setUpdatePinned(update.id, !update.isPinned);
      setRows((items) => items?.map((item) => item.id === data.id ? data : item) ?? null);
      setNotice({ text: message, failed: false });
    } catch (err) {
      setNotice({
        text: err instanceof ApiError ? err.message : 'Could not update this pin. Please try again.',
        failed: true,
      });
      if (err instanceof ApiError && (err.status === 409 || err.status === 404)) reload();
    } finally {
      setBusyId(null);
    }
  }

  function renderUpdate(update: PublicProgressUpdate) {
    const Icon = update.isPinned ? PinOff : Pin;
    return (
      <Card as="article" key={update.id} className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold wrap-anywhere text-brand-navy">{update.projectName}</h3>
          <Button
            variant={update.isPinned ? 'secondary' : 'primary'}
            size="compact"
            icon={<Icon aria-hidden="true" />}
            loading={busyId === update.id}
            disabled={busyId !== null || (!update.isPinned && full)}
            onClick={() => void toggle(update)}
          >
            {update.isPinned ? 'Unpin' : 'Pin'}
          </Button>
        </div>
        <UpdateSnapshot update={update} />
      </Card>
    );
  }

  return (
    <section className="space-y-4" aria-labelledby="pins-heading">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="pins-heading" className="text-xl font-semibold">Pinned updates</h2>
        {rows && <Badge tone="info" dot={false}>{pinned.length} of {PIN_LIMIT} pinned</Badge>}
      </div>
      {notice && <Message tone={notice.failed ? 'error' : 'success'}>{notice.text}</Message>}
      {error ? (
        <Message action={<Button size="compact" variant="secondary" onClick={reload}>Try Again</Button>}>
          {error}
        </Message>
      ) : rows === null ? (
        <SkeletonRows label="Loading public updates…" />
      ) : !rows.length ? (
        <EmptyState title="No updates to pin yet." description="Approve a milestone to publish its first update." />
      ) : (
        <>
          {full && <Message tone="info">Unpin an update to make room for another.</Message>}
          {pinned.length ? (
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,21rem),1fr))] gap-4">{pinned.map(renderUpdate)}</div>
          ) : (
            <p className="text-sm text-muted">Pin up to three updates to the top of the public page.</p>
          )}
          {available.length > 0 && (
            <>
              <h2 className="pt-3 text-xl font-semibold">Recent updates</h2>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{available.map(renderUpdate)}</div>
            </>
          )}
        </>
      )}
    </section>
  );
}
