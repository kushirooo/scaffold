'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Button, EmptyState, Message } from '@/components/ui';
import {
  GALLERY_CATEGORY_LABELS,
  PUBLIC_PROJECT_STATUS_LABELS,
  formatGalleryDate,
  getPublicFileUrl,
  getPublicStatusStyles,
} from '@/lib/gallery';
import { getPublicProjectDetail } from '@/services/galleryService';
import type { PublicProjectDetail } from '@/types/gallery';
import { PublicImpactPanel } from '@/components/impact/impact-panels';

export function PublicGalleryDetail({ listingId }: { listingId: string }) {
  const [project, setProject] = useState<PublicProjectDetail | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void getPublicProjectDetail(listingId)
      .then((item) => { if (active) setProject(item); })
      .catch((failure: unknown) => {
        if (active) setError(failure instanceof Error ? failure.message : 'Unable to load this project.');
      });
    return () => { active = false; };
  }, [listingId, attempt]);

  const photos = project?.images ?? [];
  const cover = project?.coverImage ?? photos[0];
  const otherPhotos = photos.filter((image) => image.id !== cover?.id);
  return (
    <div className="space-y-7">
      <Link href="/portfolio" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-brand-navy">
        <ArrowLeft className="size-4" aria-hidden="true" /> Back to portfolio
      </Link>
      {error ? (
        <Message action={<Button size="compact" variant="secondary" onClick={() => {
          setError(null);
          setAttempt((current) => current + 1);
        }}>Retry</Button>}>
          {error}
        </Message>
      ) : project === undefined ? (
        <p role="status" className="text-sm text-muted">Loading project…</p>
      ) : project === null ? (
        <EmptyState title="Project not found" />
      ) : (
        <article className="space-y-8">
          <header className="space-y-4">
            <div className="flex flex-wrap items-center gap-3 text-sm font-semibold text-muted">
              <span>{GALLERY_CATEGORY_LABELS[project.category]}</span>
              <span className={`rounded-full border px-2.5 py-1 text-xs ${getPublicStatusStyles(project.status)}`}>
                {PUBLIC_PROJECT_STATUS_LABELS[project.status]}
              </span>
              {project.isFeatured && <span className="text-brand-navy">Featured</span>}
            </div>
            <h1 className="font-display text-4xl wrap-break-word text-brand-navy sm:text-6xl">{project.title}</h1>
            <p className="max-w-3xl text-lg wrap-break-word text-body">{project.summary}</p>
          </header>
          {cover && (
            <figure className="space-y-2">
              <div className="relative aspect-video max-h-[34rem] overflow-hidden rounded-card bg-canvas">
                <Image src={getPublicFileUrl(cover.id)} alt={cover.caption ?? project.title} fill unoptimized
                  sizes="(max-width: 1279px) 100vw, 1232px" className="object-contain" />
              </div>
              {cover.caption && <figcaption className="text-sm wrap-break-word text-muted">{cover.caption}</figcaption>}
            </figure>
          )}
          <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
            <section aria-labelledby="project-description">
              <h2 id="project-description" className="font-display text-3xl text-ink">About this project</h2>
              <p className="mt-3 leading-relaxed wrap-break-word whitespace-pre-wrap text-body">{project.description}</p>
            </section>
            <dl className="grid h-fit gap-4 rounded-card border border-edge bg-surface p-5 text-sm sm:grid-cols-2 lg:grid-cols-1">
              {project.location && <div><dt className="font-semibold text-ink">Location</dt><dd className="mt-1 wrap-break-word text-body">{project.location}</dd></div>}
              <div><dt className="font-semibold text-ink">Start date</dt><dd className="mt-1 text-body">{formatGalleryDate(project.startDate)}</dd></div>
              <div><dt className="font-semibold text-ink">Planned end date</dt><dd className="mt-1 text-body">{formatGalleryDate(project.endDate)}</dd></div>
            </dl>
          </div>
          {otherPhotos.length > 0 && (
            <section aria-labelledby="project-photos" className="space-y-4">
              <h2 id="project-photos" className="font-display text-3xl text-ink">Project photos</h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {otherPhotos.map((image, index) => (
                  <figure key={image.id}>
                    <div className="relative aspect-[4/3] overflow-hidden rounded-card bg-canvas">
                      <Image src={getPublicFileUrl(image.id)} alt={image.caption ?? `${project.title} photo ${index + 2}`}
                        fill unoptimized sizes="(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 400px" className="object-contain" />
                    </div>
                    {image.caption && <figcaption className="mt-2 text-sm wrap-break-word text-muted">{image.caption}</figcaption>}
                  </figure>
                ))}
              </div>
            </section>
          )}
          <PublicImpactPanel listingId={project.id} key={project.id} />
        </article>
      )}
    </div>
  );
}
