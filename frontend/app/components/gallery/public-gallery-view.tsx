'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import type { GalleryFilter, PublicProjectCard } from '@/types/gallery';
import {
  GALLERY_CATEGORY_LABELS,
  GALLERY_FILTER_LABELS,
  GALLERY_FILTER_OPTIONS,
  PUBLIC_PROJECT_STATUS_LABELS,
  getPublicFileUrl,
  getPublicStatusStyles,
} from '@/lib/gallery';
import { getPublicProjects } from '@/services/galleryService';

interface PublicGalleryViewProps {
  initialProjects: PublicProjectCard[];
  initialFilter?: GalleryFilter;
}

export function PublicGalleryView({
  initialProjects,
  initialFilter = 'all',
}: PublicGalleryViewProps) {
  const [filter, setFilter] = useState<GalleryFilter>(initialFilter);
  const [projects, setProjects] = useState<PublicProjectCard[]>(initialProjects);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFilterChange(nextFilter: GalleryFilter) {
    if (nextFilter === filter) return;
    setFilter(nextFilter);
    setError(null);
    setIsLoading(true);
    try {
      const data = await getPublicProjects(nextFilter);
      setProjects(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load public projects.'
      );
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Filter buttons — large enough for mobile tap targets */}
      <div className="flex flex-wrap gap-2">
        {GALLERY_FILTER_OPTIONS.map((option) => {
          const isActive = filter === option;
          return (
            <button
              key={option}
              type="button"
              onClick={() => handleFilterChange(option)}
              disabled={isLoading}
              className={`min-h-[40px] rounded-full border px-4 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? 'border-[#08086F] bg-[#08086F] text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {GALLERY_FILTER_LABELS[option]}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {isLoading ? (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-72 animate-pulse rounded-xl border border-slate-200 bg-slate-100"
            />
          ))}
        </div>
      ) : projects.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-10 text-center">
          <p className="text-sm font-medium text-slate-700">
            No projects to show here yet.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((project) => (
            <Link
              key={project.id}
              href={`/portfolio/${project.id}`}
              className="group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition-shadow hover:shadow-md"
            >
              <div className="relative h-48 w-full bg-slate-100">
                {project.coverImage ? (
                  <Image
                    src={getPublicFileUrl(project.coverImage.id)}
                    alt={project.coverImage.caption ?? project.title}
                    fill
                    unoptimized
                    className="object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center bg-[#08086F]/5 text-[#08086F]">
                    <span className="text-xs font-semibold uppercase tracking-wider">
                      {GALLERY_CATEGORY_LABELS[project.category]}
                    </span>
                  </div>
                )}
                {project.isFeatured && (
                  <span className="absolute left-3 top-3 rounded-full bg-[#08086F] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                    Featured
                  </span>
                )}
              </div>

              <div className="flex flex-1 flex-col p-4">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500">
                    {GALLERY_CATEGORY_LABELS[project.category]}
                  </span>
                  <span
                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${getPublicStatusStyles(
                      project.status
                    )}`}
                  >
                    {PUBLIC_PROJECT_STATUS_LABELS[project.status]}
                  </span>
                </div>

                <h3 className="text-base font-semibold text-slate-900 group-hover:text-[#08086F]">
                  {project.title}
                </h3>
                <p className="mt-1.5 line-clamp-3 flex-1 text-sm text-slate-600">
                  {project.summary}
                </p>

                {project.location && (
                  <p className="mt-3 text-xs text-slate-500">
                    {project.location}
                  </p>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}