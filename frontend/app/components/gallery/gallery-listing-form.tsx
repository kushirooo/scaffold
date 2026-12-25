'use client';

import { useState, type FormEvent } from 'react';
import type { GalleryCategory, GalleryListing } from '@/types/gallery';
import {
  GALLERY_CATEGORY_LABELS,
  GALLERY_CATEGORY_OPTIONS,
  MAX_GALLERY_IMAGES,
  MAX_GALLERY_IMAGE_SIZE_BYTES,
  formatListingStatusLine,
  getListingStatusStyles,
} from '@/lib/gallery';
import {
  deleteGalleryImage,
  removeGalleryListing,
  submitGalleryListing,
  updateGalleryListing,
  uploadGalleryImage,
} from '@/services/galleryService';

interface GalleryListingFormProps {
  projectId: string;
  initialListing: GalleryListing | null;
}

export function GalleryListingForm({
  projectId,
  initialListing,
}: GalleryListingFormProps) {
  const [listing, setListing] = useState<GalleryListing | null>(initialListing);
  const [title, setTitle] = useState(initialListing?.title ?? '');
  const [summary, setSummary] = useState(initialListing?.summary ?? '');
  const [description, setDescription] = useState(
    initialListing?.description ?? ''
  );
  const [category, setCategory] = useState<GalleryCategory>(
    initialListing?.category ?? 'OTHER'
  );
  const [location, setLocation] = useState(initialListing?.location ?? '');

  const [caption, setCaption] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    setIsSaving(true);

    try {
      if (!listing) {
        const res = await submitGalleryListing(projectId, {
          title: title.trim(),
          summary: summary.trim(),
          description: description.trim(),
          category,
          location: location.trim() || null,
        });
        setListing(res.data);
        setFeedback(res.message);
      } else {
        const res = await updateGalleryListing(projectId, {
          title: title.trim(),
          summary: summary.trim(),
          description: description.trim(),
          category,
          location: location.trim() || null,
        });
        setListing(res.data);
        setFeedback(res.message);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to save gallery listing.'
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleUploadImage(e: FormEvent) {
    e.preventDefault();
    if (!listing || !selectedFile) return;

    if (selectedFile.size > MAX_GALLERY_IMAGE_SIZE_BYTES) {
      setError('Image must be 5 MB or smaller.');
      return;
    }

    setError(null);
    setFeedback(null);
    setIsUploading(true);
    try {
      const res = await uploadGalleryImage(projectId, selectedFile, caption);
      setListing(res.data);
      setSelectedFile(null);
      setCaption('');
      setFeedback(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload image.');
    } finally {
      setIsUploading(false);
    }
  }

  async function handleSetCover(imageId: string) {
    if (!listing) return;
    setError(null);
    setFeedback(null);
    try {
      const res = await updateGalleryListing(projectId, {
        coverImageId: imageId,
      });
      setListing(res.data);
      setFeedback(res.message);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to set cover image.'
      );
    }
  }

  async function handleDeleteImage(attachmentId: string) {
    if (!listing) return;
    setError(null);
    setFeedback(null);
    try {
      const res = await deleteGalleryImage(projectId, attachmentId);
      setListing(res.data);
      setFeedback(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove image.');
    }
  }

  async function handleRemoveFromGallery() {
    if (!listing) return;
    setError(null);
    setFeedback(null);
    setIsRemoving(true);
    try {
      const res = await removeGalleryListing(listing.id);
      setListing(res.data);
      setFeedback(res.message);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to remove listing.'
      );
    } finally {
      setIsRemoving(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Status Banner */}
      {listing && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div className="space-y-1">
            <span className="text-xs font-medium text-slate-500">
              Gallery Status
            </span>
            <div>
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${getListingStatusStyles(
                  listing.status
                )}`}
              >
                {formatListingStatusLine(
                  listing.status,
                  listing.rejectionReason
                )}
              </span>
            </div>
          </div>

          {listing.status !== 'REMOVED' && (
            <button
              type="button"
              onClick={handleRemoveFromGallery}
              disabled={isRemoving}
              className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
            >
              {isRemoving ? 'Removing...' : 'Remove from gallery'}
            </button>
          )}
        </div>
      )}

      {feedback && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          {feedback}
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Listing Details Form */}
      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Public Listing Details
          </h3>
          <p className="text-xs text-slate-500">
            {listing?.status === 'APPROVED'
              ? 'Editing a published listing will hide it until an admin approves it again.'
              : 'An admin must approve this listing before it appears in the public gallery.'}
          </p>
        </div>

        <div className="space-y-1">
          <label
            htmlFor="gallery-title"
            className="text-sm font-medium text-slate-700"
          >
            Public Title *
          </label>
          <input
            id="gallery-title"
            type="text"
            required
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Taman Ilmu School, Block A"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#08086F] focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <label
              htmlFor="gallery-category"
              className="text-sm font-medium text-slate-700"
            >
              Category *
            </label>
            <select
              id="gallery-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as GalleryCategory)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#08086F] focus:outline-none"
            >
              {GALLERY_CATEGORY_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {GALLERY_CATEGORY_LABELS[opt]}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="gallery-location"
              className="text-sm font-medium text-slate-700"
            >
              Location
            </label>
            <input
              id="gallery-location"
              type="text"
              maxLength={100}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g. Seremban, Negeri Sembilan"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#08086F] focus:outline-none"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label
            htmlFor="gallery-summary"
            className="text-sm font-medium text-slate-700"
          >
            Short Description (for card) *
          </label>
          <textarea
            id="gallery-summary"
            required
            rows={2}
            maxLength={200}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="Brief summary shown on the gallery card (max 200 characters)."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#08086F] focus:outline-none"
          />
          <p className="text-right text-[11px] text-slate-400">
            {summary.length}/200
          </p>
        </div>

        <div className="space-y-1">
          <label
            htmlFor="gallery-description"
            className="text-sm font-medium text-slate-700"
          >
            Full Description *
          </label>
          <textarea
            id="gallery-description"
            required
            rows={5}
            maxLength={3000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Detailed description shown on the public project page."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#08086F] focus:outline-none"
          />
          <p className="text-right text-[11px] text-slate-400">
            {description.length}/3000
          </p>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={isSaving}
            className="rounded-lg bg-[#08086F] px-4 py-2 text-sm font-medium text-white hover:bg-[#08086F]/90 disabled:opacity-50"
          >
            {isSaving
              ? 'Saving...'
              : listing
                ? 'Save Changes'
                : 'Submit to Public Gallery'}
          </button>
        </div>
      </form>

      {/* Photos Section (only once a listing exists) */}
      {listing && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Gallery Photos ({listing.images.length}/{MAX_GALLERY_IMAGES})
            </h3>
            <p className="text-xs text-slate-500">
              Upload up to 6 JPEG, PNG, or WebP photos (max 5 MB each).
            </p>
          </div>

          {listing.images.length > 0 && (
            <ul className="space-y-2">
              {listing.images.map((img) => {
                const isCover = listing.coverImageId === img.id;
                return (
                  <li
                    key={img.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-800">
                        {img.fileName}{' '}
                        {isCover && (
                          <span className="ml-1 rounded bg-[#08086F] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                            Cover
                          </span>
                        )}
                      </p>
                      {img.caption && (
                        <p className="truncate text-xs text-slate-500">
                          {img.caption}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {!isCover && (
                        <button
                          type="button"
                          onClick={() => handleSetCover(img.id)}
                          className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          Set as cover
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDeleteImage(img.id)}
                        className="rounded border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                      >
                        Remove
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {listing.images.length < MAX_GALLERY_IMAGES && (
            <form
              onSubmit={handleUploadImage}
              className="grid grid-cols-1 gap-3 border-t border-slate-200 pt-4 sm:grid-cols-3"
            >
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                className="text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-slate-700 hover:file:bg-slate-200"
              />
              <input
                type="text"
                maxLength={200}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Optional caption"
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 focus:border-[#08086F] focus:outline-none"
              />
              <button
                type="submit"
                disabled={!selectedFile || isUploading}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {isUploading ? 'Uploading...' : 'Add Photo'}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}