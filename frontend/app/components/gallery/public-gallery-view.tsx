'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowUpRight, Building2, Factory, GraduationCap, HeartPulse, House, Route } from 'lucide-react';
import { Button, EmptyState, Message, buttonClasses } from '@/components/ui';
import {
  GALLERY_CATEGORY_LABELS,
  GALLERY_FILTER_LABELS,
  GALLERY_FILTER_OPTIONS,
  PUBLIC_PROJECT_STATUS_LABELS,
  getPublicFileUrl,
  getPublicStatusStyles,
} from '@/lib/gallery';
import { getPublicProjects } from '@/services/galleryService';
import type { GalleryCategory, GalleryFilter, PublicProjectCard } from '@/types/gallery';

const CATEGORY_ICONS = {
  RESIDENTIAL: House,
  EDUCATION: GraduationCap,
  HEALTHCARE: HeartPulse,
  INFRASTRUCTURE: Route,
  COMMERCIAL: Building2,
  INDUSTRIAL: Factory,
  OTHER: Building2,
} satisfies Record<GalleryCategory, typeof Building2>;

export function PublicProjectGrid({ projects }: { projects: PublicProjectCard[] }) {
  return (
    <ul className="grid min-w-0 grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {projects.map((project) => {
        const Icon = CATEGORY_ICONS[project.category];
        return (
          <li key={project.id} className="min-w-0">
            <Link
              href={`/portfolio/${encodeURIComponent(project.id)}`}
              className="group flex h-full flex-col overflow-hidden rounded-card border border-edge bg-surface shadow-card"
            >
              <div className="relative aspect-[16/10] bg-canvas">
                {project.coverImage ? (
                  <Image
                    src={getPublicFileUrl(project.coverImage.id)}
                    alt={project.coverImage.caption ?? project.title}
                    fill
                    unoptimized
                    sizes="(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 400px"
                    className="object-cover"
                  />
                ) : (
                  <div className="grid h-full place-items-center text-brand-navy">
                    <Icon className="size-12" aria-hidden="true" />
                  </div>
                )}
                {project.isFeatured && (
                  <span className="absolute top-3 left-3 rounded-full bg-brand-navy px-3 py-1 text-xs font-semibold text-white">
                    Featured
                  </span>
                )}
              </div>
              <div className="flex flex-1 flex-col gap-3 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
                  <span className="text-muted">{GALLERY_CATEGORY_LABELS[project.category]}</span>
                  <span className={`rounded-full border px-2.5 py-1 ${getPublicStatusStyles(project.status)}`}>
                    {PUBLIC_PROJECT_STATUS_LABELS[project.status]}
                  </span>
                </div>
                <h3 className="flex items-start justify-between gap-2 text-lg font-semibold wrap-break-word text-ink group-hover:text-brand-navy">
                  <span className="min-w-0">{project.title}</span>
                  <ArrowUpRight className="mt-1 size-4 shrink-0 text-brand-navy" aria-hidden="true" />
                </h3>
                <p className="line-clamp-3 text-sm leading-relaxed wrap-break-word text-body">{project.summary}</p>
                {project.location && <p className="mt-auto pt-1 text-xs wrap-break-word text-muted">{project.location}</p>}
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

type GalleryResult = { projects: PublicProjectCard[] } | { error: string };

function usePublicProjects(filter: GalleryFilter, attempt = 0) {
  const [result, setResult] = useState<{ data: GalleryResult; attempt: number } | null>(null);
  useEffect(() => {
    let active = true;
    void getPublicProjects(filter)
      .then((projects) => { if (active) setResult({ data: { projects }, attempt }); })
      .catch((error: unknown) => {
        if (active) {
          const message = error instanceof Error ? error.message : 'Unable to load projects.';
          setResult({ data: { error: message }, attempt });
        }
      });
    return () => { active = false; };
  }, [filter, attempt]);
  return result?.attempt === attempt ? result.data : null;
}

function FilteredProjects({ filter }: { filter: GalleryFilter }) {
  const [attempt, setAttempt] = useState(0);
  const result = usePublicProjects(filter, attempt);

  if (!result) return <p role="status" className="py-8 text-sm text-muted">Loading projects…</p>;
  if ('error' in result) {
    return (
      <Message action={<Button variant="secondary" size="compact" onClick={() => setAttempt((value) => value + 1)}>Retry</Button>}>
        {result.error}
      </Message>
    );
  }
  if (!result.projects.length) return <EmptyState title="No projects to show here yet." />;
  return <PublicProjectGrid projects={result.projects} />;
}

export function PublicGalleryView() {
  const [filter, setFilter] = useState<GalleryFilter>('all');
  return (
    <div className="space-y-6">
      <div role="group" aria-label="Filter projects" className="flex flex-wrap gap-2">
        {GALLERY_FILTER_OPTIONS.map((option) => (
          <Button
            key={option}
            aria-pressed={filter === option}
            variant={filter === option ? 'primary' : 'secondary'}
            onClick={() => setFilter(option)}
          >
            {GALLERY_FILTER_LABELS[option]}
          </Button>
        ))}
      </div>
      <FilteredProjects key={filter} filter={filter} />
    </div>
  );
}

export function FeaturedProjects() {
  const result = usePublicProjects('featured');
  if (!result || 'error' in result || !result.projects.length) return null;

  return (
    <section aria-labelledby="featured-projects" className="mx-auto max-w-7xl space-y-6 px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 id="featured-projects" className="font-display text-4xl text-ink">Featured projects</h2>
        <Link href="/portfolio" className={buttonClasses({ variant: 'secondary' })}>View portfolio</Link>
      </div>
      <PublicProjectGrid projects={result.projects} />
    </section>
  );
}
