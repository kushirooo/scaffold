'use client';

import { useEffect, useState } from 'react';
import { Button, Message } from '@/components/ui';
import { getProjectGalleryListing } from '@/services/galleryService';
import type { GalleryListing } from '@/types/gallery';
import { GalleryListingForm } from './gallery-listing-form';

export function ProjectGalleryPanel({ projectId }: { projectId: string }) {
  const [listing, setListing] = useState<GalleryListing | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void getProjectGalleryListing(projectId)
      .then((value) => { if (active) setListing(value); })
      .catch((failure: unknown) => {
        if (active) setError(failure instanceof Error ? failure.message : 'Unable to load the gallery listing.');
      });
    return () => { active = false; };
  }, [projectId, attempt]);

  if (error) {
    return (
      <Message action={<Button size="compact" variant="secondary" onClick={() => {
        setError(null);
        setAttempt((current) => current + 1);
      }}>Retry</Button>}>
        {error}
      </Message>
    );
  }
  if (listing === undefined) return <p role="status" className="text-sm text-muted">Loading gallery listing…</p>;

  return <GalleryListingForm projectId={projectId} initialListing={listing} />;
}
