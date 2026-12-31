'use client';

import { useState, type FormEvent } from 'react';
import { Button, Dialog } from '@/components/ui';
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
import { GalleryImagePreview } from './gallery-image-preview';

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
  const [isEditingPhoto, setIsEditingPhoto] = useState(false);
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = isSaving || isUploading || isRemoving || isEditingPhoto;
  const coverId = listing?.coverImageId ?? listing?.images[0]?.id;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setFeedback(null);
    if (!title.trim() || !summary.trim() || !description.trim()) {
      setError('Enter a title, summary and description.');
      return;
    }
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
    if (busy || !listing || !selectedFile) return;
    const form = e.currentTarget as HTMLFormElement;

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
      form.reset();
      setFeedback(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload image.');
    } finally {
      setIsUploading(false);
    }
  }

  async function handleSetCover(imageId: string | null) {
    if (!listing || busy) return;
    setError(null);
    setFeedback(null);
    setIsEditingPhoto(true);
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
    } finally {
      setIsEditingPhoto(false);
    }
  }

  async function handleDeleteImage(attachmentId: string) {
    if (!listing || busy) return;
    setError(null);
    setFeedback(null);
    setIsEditingPhoto(true);
    try {
      const res = await deleteGalleryImage(projectId, attachmentId);
      setListing(res.data);
      setFeedback(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove image.');
    } finally {
      setIsEditingPhoto(false);
    }
  }

  async function handleRemoveFromGallery() {
    if (!listing || busy) return;
    setConfirmRemoval(false);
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
            {listing.removalReason && listing.status === 'REMOVED' && (
              <p className="text-xs text-slate-600">{listing.removalReason}</p>
            )}
          </div>

          {listing.status !== 'REMOVED' && (
            <button
              type="button"
              onClick={() => setConfirmRemoval(true)}
              disabled={busy}
              className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
            >
              {isRemoving ? 'Removing...' : 'Remove from gallery'}
            </button>
          )}
        </div>
      )}

      {feedback && (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          {feedback}
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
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
            disabled={busy}
            className="rounded-lg bg-[#08086F] px-4 py-2 text-sm font-medium text-white hover:bg-[#08086F]/90 disabled:opacity-50"
          >
            {isSaving
              ? 'Saving...'
              : !listing || listing.status === 'REJECTED' || listing.status === 'REMOVED'
                ? 'Submit to Public Gallery'
                : 'Save changes'}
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
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {listing.images.map((img) => {
                const isCover = coverId === img.id;
                return (
                  <li
                    key={img.id}
                    className="min-w-0 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm"
                  >
                    <GalleryImagePreview image={img} />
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
                    <div className="flex flex-wrap items-center gap-2">
                      {!isCover && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleSetCover(img.id)}
                          className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          Set as cover
                        </button>
                      )}
                      {isCover && listing.coverImageId && (
                        <button type="button" disabled={busy} onClick={() => handleSetCover(null)}
                          className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100">
                          Use default cover
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={`Remove photo ${img.fileName}`}
                        disabled={busy}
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
                aria-label="Gallery photo"
                disabled={busy}
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                className="text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-slate-700 hover:file:bg-slate-200"
              />
              <input
                type="text"
                aria-label="Photo caption"
                disabled={busy}
                maxLength={200}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Optional caption"
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 focus:border-[#08086F] focus:outline-none"
              />
              <button
                type="submit"
                disabled={!selectedFile || busy}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {isUploading ? 'Uploading...' : 'Add Photo'}
              </button>
            </form>
          )}
        </div>
      )}
      <Dialog
        open={confirmRemoval}
        onClose={() => setConfirmRemoval(false)}
        title="Remove from gallery?"
        titleId="remove-gallery-listing"
        description="The public listing and its photos will be hidden. You can submit it for approval again later."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmRemoval(false)}>Cancel</Button>
            <Button variant="danger" onClick={() => void handleRemoveFromGallery()}>Remove listing</Button>
          </>
        }
      />
    </div>
  );
}
