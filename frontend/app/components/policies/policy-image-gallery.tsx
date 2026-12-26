'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Image from 'next/image';
import { Upload } from 'lucide-react';
import { Badge, Button, Dialog, EmptyState, Field, Input, Message, Skeleton } from '@/components/ui';
import { READ_STATUS_TONE } from '@/lib/tones';
import { fetchAttachment } from '@/services/attachmentService';
import { apiPolicyService as policyService } from '@/services/policyService';
import { POLICY_IMAGE_READ_STATUS_LABELS, type Policy, type PolicyImage } from '@/types/policy';
import type { SystemRole } from '@/types/auth';

interface PolicyImageGalleryProps {
  policy: Policy;
  role: SystemRole;
  onImagesChange: () => Promise<void> | void;
}

interface PreviewImageProps {
  image: PolicyImage;
  onPreview: (image: PolicyImage, url: string) => void;
}

function PreviewImage({ image, onPreview }: PreviewImageProps) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    void fetchAttachment(image.id)
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch((failure: unknown) => {
        if (active) setError(failure instanceof Error ? failure.message : 'This policy image could not be loaded.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [image.id, attempt]);

  return (
    <>
      <div className="relative flex h-52 items-center justify-center bg-canvas">
        {loading && (
          <div role="status" aria-live="polite" className="absolute inset-0 p-3">
            <span className="sr-only">Loading image preview…</span>
            <Skeleton className="size-full" />
          </div>
        )}
        {!loading && error && (
          <div className="flex flex-col items-center gap-2 px-4 text-center">
            <p className="text-sm text-danger-text" role="alert">{error}</p>
            <Button variant="secondary" size="compact" onClick={() => { setError(null); setLoading(true); setAttempt((current) => current + 1); }}>Retry</Button>
          </div>
        )}
        {!loading && url && (
          <button type="button" onClick={() => onPreview(image, url)} aria-label={`Preview ${image.caption ?? image.fileName}`} className="absolute inset-0 cursor-zoom-in transition-opacity hover:opacity-80">
            <Image src={url} alt={image.caption ?? image.fileName} fill unoptimized sizes="(max-width: 768px) 100vw, 33vw" className="object-contain p-3" />
          </button>
        )}
      </div>
      <div className="px-4 pt-3">
        <p className="text-sm font-medium text-ink">{image.caption ?? image.fileName}</p>
        <p className="mt-1 truncate font-mono text-xs text-muted">{image.fileName}</p>
      </div>
    </>
  );
}

export default function PolicyImageGallery({ policy, role, onImagesChange }: PolicyImageGalleryProps) {
  const [selected, setSelected] = useState<{ image: PolicyImage; url: string } | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [caption, setCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const canManage = role === 'ADMIN';
  const full = policy.images.length >= 10;

  const upload = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!file) {
      setFeedback({ kind: 'error', text: 'Choose an image file to upload.' });
      return;
    }
    setUploading(true);
    setFeedback(null);
    try {
      await policyService.addImage(policy.id, { file, caption });
      await onImagesChange();
      setFile(null);
      setCaption('');
      const input = document.getElementById('policy-image-file') as HTMLInputElement | null;
      if (input) input.value = '';
      setFeedback({ kind: 'success', text: 'Image uploaded to this policy.' });
    } catch (failure: unknown) {
      setFeedback({ kind: 'error', text: failure instanceof Error ? failure.message : 'Image could not be uploaded.' });
    } finally {
      setUploading(false);
    }
  };

  const remove = async (image: PolicyImage) => {
    if (!window.confirm(`Remove “${image.caption ?? image.fileName}” from this policy? This cannot be undone.`)) return;
    setRemovingId(image.id);
    setFeedback(null);
    try {
      await policyService.removeImage(policy.id, image.id);
      await onImagesChange();
      setFeedback({ kind: 'success', text: 'Image removed from this policy.' });
    } catch (failure: unknown) {
      setFeedback({ kind: 'error', text: failure instanceof Error ? failure.message : 'Image could not be removed.' });
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <>
      {canManage && (
        <form onSubmit={(event) => void upload(event)} className="mb-4 rounded-tile border border-edge bg-canvas p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-ink">Manage Policy Images</h3>
              <p className="mt-1 text-xs text-muted">JPEG, PNG or WebP · up to 5 MB · maximum 10 images</p>
            </div>
            <Badge tone="neutral" dot={false}>{policy.images.length}/10 Images</Badge>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
            <Field label="Image File" htmlFor="policy-image-file">
              <Input
                id="policy-image-file"
                type="file"
                accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                onChange={(event) => { setFile(event.target.files?.[0] ?? null); setFeedback(null); }}
                disabled={full || uploading}
                className="py-2 text-sm text-body file:mr-3 file:h-8 file:rounded-control file:border-0 file:bg-brand-navy/10 file:px-3 file:text-sm file:font-semibold file:text-brand-navy"
              />
            </Field>
            <Field
              label={<>Caption <span className="font-normal text-muted">(<span className="font-mono">{caption.length}/200</span>)</span></>}
              htmlFor="policy-image-caption"
            >
              <Input id="policy-image-caption" value={caption} onChange={(event) => setCaption(event.target.value)} maxLength={200} disabled={uploading} />
            </Field>
            <Button type="submit" loading={uploading} disabled={full} icon={<Upload aria-hidden="true" />}>
              {uploading ? 'Uploading…' : 'Upload Image'}
            </Button>
          </div>
          {uploading && (
            <div className="mt-3" role="status">
              <div className="h-1.5 overflow-hidden rounded-full bg-surface">
                <div className="h-full w-2/3 animate-pulse rounded-full bg-brand-navy motion-reduce:animate-none" />
              </div>
              <p className="mt-1 text-xs text-muted">{'Uploading image…'}</p>
            </div>
          )}
          {feedback && <Message tone={feedback.kind} className="mt-3">{feedback.text}</Message>}
        </form>
      )}
      {policy.images.length === 0 ? (
        <EmptyState title="No Images" description="This policy has no images." />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {policy.images.map((image) => (
            <li key={image.id} className="flex flex-col overflow-hidden rounded-tile border border-edge bg-surface">
              <PreviewImage image={image} onPreview={(item, url) => setSelected({ image: item, url })} />
              <div className="mt-auto flex flex-wrap items-center justify-between gap-2 px-4 pb-4 pt-3">
                <Badge tone={READ_STATUS_TONE[image.readStatus]}>{POLICY_IMAGE_READ_STATUS_LABELS[image.readStatus]}</Badge>
                {canManage && (
                  <Button variant="danger-soft" size="compact" onClick={() => void remove(image)} loading={removingId === image.id}>
                    {removingId === image.id ? 'Removing…' : 'Remove Image'}
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <Dialog
        open={selected !== null}
        onClose={() => setSelected(null)}
        titleId="policy-image-title"
        title={selected ? selected.image.caption ?? selected.image.fileName : ''}
        size="lg"
      >
        {selected && (
          <div className="relative h-[70vh] overflow-hidden rounded-tile bg-canvas">
            <Image src={selected.url} alt={selected.image.caption ?? selected.image.fileName} fill unoptimized sizes="100vw" className="object-contain p-4" />
          </div>
        )}
      </Dialog>
    </>
  );
}
