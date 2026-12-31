'use client';

import { useEffect, useState } from 'react';
import { Button, Dialog, EmptyState, Label, Message, Segmented, Textarea } from '@/components/ui';
import { ApiError } from '@/lib/api';
import {
  GALLERY_CATEGORY_LABELS,
  LISTING_STATUS_LABELS,
  formatGalleryDate,
  getListingStatusStyles,
} from '@/lib/gallery';
import {
  approveGalleryListing,
  getGalleryListingsByStatus,
  rejectGalleryListing,
  removeGalleryListing,
  setGalleryListingFeatured,
} from '@/services/galleryService';
import type { GalleryListing, ListingStatus } from '@/types/gallery';
import { GalleryImagePreview } from './gallery-image-preview';

type Action = 'approve' | 'reject' | 'feature' | 'remove';
type Result = { items: GalleryListing[] } | { error: string };

const QUEUE_OPTIONS: { value: ListingStatus; label: string }[] = [
  { value: 'PENDING', label: 'Waiting for approval' },
  { value: 'APPROVED', label: 'Published' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'REMOVED', label: 'Removed' },
];

function GalleryReview({
  listing,
  onClose,
  onRefresh,
}: {
  listing: GalleryListing;
  onClose: () => void;
  onRefresh: (message: string, conflict?: boolean) => void;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState<Action | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pending = listing.status === 'PENDING';
  const published = listing.status === 'APPROVED';
  const coverId = listing.coverImageId ?? listing.images[0]?.id;

  async function moderate(action: Action) {
    const note = reason.trim();
    if (action === 'reject' && !note) {
      setError('Enter a reason for rejecting this listing.');
      return;
    }
    setBusy(action);
    setError(null);
    try {
      const request = {
        approve: () => approveGalleryListing(listing.id, listing.updatedAt),
        reject: () => rejectGalleryListing(listing.id, listing.updatedAt, note),
        feature: () => setGalleryListingFeatured(listing.id, !listing.isFeatured),
        remove: () => removeGalleryListing(listing.id, note || undefined),
      }[action];
      const result = await request();
      onRefresh(result.message);
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : 'Unable to update this listing.';
      if (failure instanceof ApiError &&
          ['LISTING_CHANGED', 'LISTING_NOT_PENDING', 'LISTING_NOT_APPROVED'].includes(failure.code ?? '')) {
        onRefresh(message, true);
      } else {
        setError(message);
      }
    } finally {
      setBusy(null);
    }
  }

  return (
    <Dialog open title={listing.title} titleId="gallery-review-title" size="lg"
      onClose={() => { if (!busy) onClose(); }} closeDisabled={busy !== null}
      description={`${listing.projectName} · ${LISTING_STATUS_LABELS[listing.status]}`}
      footer={
        <>
          <Button variant="secondary" disabled={busy !== null} onClick={onClose}>Close</Button>
          {listing.status !== 'REMOVED' && (
            <Button variant="danger-soft" disabled={busy !== null} loading={busy === 'remove'} onClick={() => void moderate('remove')}>
              Remove from gallery
            </Button>
          )}
          {published && (
            <Button disabled={busy !== null} loading={busy === 'feature'} onClick={() => void moderate('feature')}>
              {listing.isFeatured ? 'Unfeature' : 'Feature'}
            </Button>
          )}
          {pending && (
            <>
              <Button variant="danger-soft" disabled={busy !== null} loading={busy === 'reject'} onClick={() => void moderate('reject')}>Reject</Button>
              <Button disabled={busy !== null} loading={busy === 'approve'} onClick={() => void moderate('approve')}>Approve</Button>
            </>
          )}
        </>
      }
    >
      <div className="space-y-4 wrap-break-word">
        <p className="text-sm text-muted">
          {GALLERY_CATEGORY_LABELS[listing.category]}{listing.location && ` · ${listing.location}`}
        </p>
        <p className="font-semibold text-ink">{listing.summary}</p>
        <p className="text-sm leading-relaxed whitespace-pre-wrap text-body">{listing.description}</p>
        <p className="text-sm text-muted">Submitted by {listing.submittedByName} on {formatGalleryDate(listing.submittedAt)}</p>
        {listing.rejectionReason && <Message tone="info" title="Rejection reason">{listing.rejectionReason}</Message>}
        {listing.removalReason && <Message tone="info" title="Removal reason">{listing.removalReason}</Message>}
        {listing.images.length > 0 && (
          <ul aria-label="Gallery photos" className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
            {listing.images.map((image) => (
              <li key={image.id} className="min-w-0 space-y-1 text-xs text-body">
                <GalleryImagePreview image={image} />
                <p>{image.caption || image.fileName}{image.id === coverId && ' · Cover'}</p>
              </li>
            ))}
          </ul>
        )}
        {listing.status !== 'REMOVED' && (
          <div className="space-y-1">
            <Label htmlFor="gallery-moderation-reason">Reason</Label>
            <Textarea id="gallery-moderation-reason" value={reason} maxLength={500}
              disabled={busy !== null} onChange={(event) => setReason(event.target.value)}
              aria-describedby="gallery-moderation-hint" />
            <p id="gallery-moderation-hint" className="text-xs text-muted">
              {pending ? 'Required to reject a listing. Optional when removing it.' : 'Optional when removing the listing.'}
            </p>
          </div>
        )}
        {error && <Message>{error}</Message>}
      </div>
    </Dialog>
  );
}

export function AdminGalleryPanel() {
  const [status, setStatus] = useState<ListingStatus>('PENDING');
  const [result, setResult] = useState<Result | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<GalleryListing | null>(null);
  const [notice, setNotice] = useState<{ message: string; conflict: boolean } | null>(null);

  useEffect(() => {
    let active = true;
    void getGalleryListingsByStatus(status)
      .then((items) => { if (active) setResult({ items }); })
      .catch((failure: unknown) => {
        if (active) setResult({ error: failure instanceof Error ? failure.message : 'Unable to load gallery listings.' });
      });
    return () => { active = false; };
  }, [status, attempt]);

  function refresh() {
    setResult(null);
    setAttempt((current) => current + 1);
  }

  return (
    <section aria-label="Gallery moderation" className="space-y-4">
      <Segmented label="Listing status" value={status} options={QUEUE_OPTIONS}
        onChange={(next) => {
          if (next === status) return;
          setStatus(next);
          setResult(null);
          setNotice(null);
        }} />
      {notice && <Message tone={notice.conflict ? 'warning' : 'success'}>{notice.message}</Message>}
      {!result ? (
        <p role="status" className="text-sm text-muted">Loading gallery listings…</p>
      ) : 'error' in result ? (
        <Message action={<Button size="compact" variant="secondary" onClick={refresh}>Retry</Button>}>{result.error}</Message>
      ) : result.items.length === 0 ? (
        <EmptyState title="No listings in this view." />
      ) : (
        <ul className="space-y-3">
          {result.items.map((listing) => (
            <li key={listing.id} className="flex flex-wrap items-center justify-between gap-4 rounded-card border border-edge bg-surface p-5">
              <div className="min-w-0 space-y-2 wrap-break-word">
                <h2 className="font-semibold text-ink">{listing.title}</h2>
                <p className="text-sm text-muted">{listing.projectName}{listing.ownerName && ` · ${listing.ownerName}`}</p>
                <span className={`inline-block rounded-full border px-2.5 py-1 text-xs ${getListingStatusStyles(listing.status)}`}>
                  {LISTING_STATUS_LABELS[listing.status]}{listing.isFeatured && ' · Featured'}
                </span>
              </div>
              <Button variant="secondary" aria-label={`Review ${listing.title}`} onClick={() => setSelected(listing)}>Review listing</Button>
            </li>
          ))}
        </ul>
      )}
      {selected && <GalleryReview key={selected.id} listing={selected}
        onClose={() => setSelected(null)}
        onRefresh={(message, conflict = false) => {
          setSelected(null);
          setNotice({ message, conflict });
          refresh();
        }} />}
    </section>
  );
}
