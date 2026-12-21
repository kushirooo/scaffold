'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import Image from 'next/image';
import { getMockPolicyImageBlob } from '@/services/policyMockService';
import { fetchAttachment } from '@/services/attachmentService';
import { getPolicyService, isUs12DemoMode } from '@/services/us12ServiceMode';
import type { Policy, PolicyImage } from '@/types/policy';
import type { SystemRole } from '@/types/auth';

interface PolicyImageGalleryProps {
  policy: Policy;
  role: SystemRole;
  onImagesChange: (images: PolicyImage[]) => void;
}

interface PreviewImageProps {
  policyId: string;
  image: PolicyImage;
  role: SystemRole;
  demoMode: boolean;
  onPreview: (image: PolicyImage, url: string) => void;
}

function PreviewImage({ policyId, image, role, demoMode, onPreview }: PreviewImageProps) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    void (demoMode ? getMockPolicyImageBlob(policyId, image.id, role) : fetchAttachment(image.id))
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
  }, [policyId, image.id, role, demoMode, attempt]);

  return (
    <div className="overflow-hidden rounded-t-2xl border border-border-default bg-white shadow-card">
      <div className="relative flex h-52 items-center justify-center bg-section-alt">
        {loading && <p className="text-sm text-text-secondary" role="status">Loading image preview…</p>}
        {!loading && error && <div className="px-4 text-center"><p className="text-sm text-danger-text" role="alert">{error}</p><button type="button" onClick={() => { setError(null); setLoading(true); setAttempt((current) => current + 1); }} className="mt-2 rounded-lg border border-border-default px-3 py-2 text-xs font-semibold text-text-secondary hover:bg-white">Retry</button></div>}
        {!loading && url && <button type="button" onClick={() => onPreview(image, url)} aria-label={`Preview ${image.caption ?? image.fileName}`} className="absolute inset-0 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-brand-navy"><Image src={url} alt={image.caption ?? image.fileName} fill unoptimized sizes="(max-width: 768px) 100vw, 33vw" className="object-contain p-3" /></button>}
      </div>
      <div className="px-4 py-3"><p className="text-sm font-medium text-text-primary">{image.caption ?? image.fileName}</p><p className="mt-1 text-xs text-text-muted">{demoMode ? 'Sample image · ' : ''}{image.fileName}</p></div>
    </div>
  );
}

const READ_STATUS_LABELS: Record<PolicyImage['readStatus'], string> = {
  PENDING: 'Pending processing',
  DONE: 'Processing complete',
  FAILED: 'Processing failed',
  SKIPPED: 'Processing skipped',
};

export default function PolicyImageGallery({ policy, role, onImagesChange }: PolicyImageGalleryProps) {
  const [selected, setSelected] = useState<{ image: PolicyImage; url: string } | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [caption, setCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const canManage = role === 'ADMIN';
  const demoMode = isUs12DemoMode();
  const policyService = useMemo(() => getPolicyService(role), [role]);

  const upload = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!file) {
      setFeedback({ kind: 'error', text: 'Choose an image file to upload.' });
      return;
    }
    setUploading(true);
    setFeedback(null);
    try {
      const image = await policyService.addImage(policy.id, { file, caption });
      onImagesChange([...policy.images, image]);
      setFile(null);
      setCaption('');
      const input = document.getElementById('policy-image-file') as HTMLInputElement | null;
      if (input) input.value = '';
      setFeedback({ kind: 'success', text: demoMode ? 'Sample image added to this policy.' : 'Image uploaded to this policy.' });
    } catch (failure: unknown) {
      setFeedback({ kind: 'error', text: failure instanceof Error ? failure.message : 'Image could not be uploaded.' });
    } finally {
      setUploading(false);
    }
  };

  const remove = async (image: PolicyImage) => {
    setRemovingId(image.id);
    setFeedback(null);
    try {
      await policyService.removeImage(policy.id, image.id);
      onImagesChange(policy.images.filter((item) => item.id !== image.id));
      setFeedback({ kind: 'success', text: 'Image removed from this policy.' });
    } catch (failure: unknown) {
      setFeedback({ kind: 'error', text: failure instanceof Error ? failure.message : 'Image could not be removed.' });
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <>
      {canManage && <form onSubmit={(event) => void upload(event)} className="mb-5 rounded-2xl border border-border-default bg-section-alt p-4 sm:p-5"><div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="text-sm font-semibold text-text-primary">Manage policy images</h3><p className="mt-1 text-xs text-text-secondary">JPEG, PNG or WebP · up to 5 MB · maximum 10 images</p></div><span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-text-secondary">{policy.images.length}/10 images</span></div><div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"><div><label htmlFor="policy-image-file" className="mb-1.5 block text-xs font-semibold text-text-primary">Image file</label><input id="policy-image-file" type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" onChange={(event) => { setFile(event.target.files?.[0] ?? null); setFeedback(null); }} disabled={policy.images.length >= 10 || uploading} className="block min-h-11 w-full rounded-xl border border-border-default bg-white px-2 py-2 text-xs text-text-secondary file:mr-2 file:rounded-lg file:border-0 file:bg-section-alt file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-brand-navy" /></div><div><label htmlFor="policy-image-caption" className="mb-1.5 block text-xs font-semibold text-text-primary">Caption <span className="font-normal text-text-muted">({caption.length}/200 · optional)</span></label><input id="policy-image-caption" value={caption} onChange={(event) => setCaption(event.target.value)} maxLength={200} disabled={uploading} className="min-h-11 w-full rounded-xl border border-border-default bg-white px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy" /></div><button type="submit" disabled={uploading || policy.images.length >= 10} className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand-navy px-4 text-sm font-semibold text-white hover:bg-brand-navy-raised disabled:cursor-wait disabled:opacity-60">{uploading ? 'Uploading…' : 'Upload image'}</button></div>{uploading && <div className="mt-3" role="status"><div className="h-1.5 overflow-hidden rounded-full bg-white"><div className="h-full w-2/3 animate-pulse rounded-full bg-brand-navy motion-reduce:animate-none" /></div><p className="mt-1 text-xs text-text-secondary">Uploading sample image…</p></div>}{feedback && <p className={`mt-3 rounded-lg px-3 py-2 text-xs ${feedback.kind === 'error' ? 'border border-danger/30 bg-danger-subtle text-danger-text' : 'border border-emerald-200 bg-emerald-50 text-emerald-900'}`} role={feedback.kind === 'error' ? 'alert' : 'status'}>{feedback.text}</p>}</form>}
      {policy.images.length === 0 ? <p className="rounded-xl bg-section-alt px-4 py-5 text-sm text-text-secondary">This policy has no images.</p> : <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{policy.images.map((image) => <li key={image.id} className="relative"><PreviewImage policyId={policy.id} image={image} role={role} demoMode={demoMode} onPreview={(item, url) => setSelected({ image: item, url })} /><div className="flex flex-wrap items-center justify-between gap-2 rounded-b-2xl border border-t-0 border-border-default bg-white px-4 pb-3 text-xs"><span className="text-text-muted">{READ_STATUS_LABELS[image.readStatus]}</span>{canManage && <button type="button" onClick={() => void remove(image)} disabled={removingId === image.id} className="font-semibold text-danger-text underline decoration-danger/40 underline-offset-2 disabled:opacity-50">{removingId === image.id ? 'Removing…' : 'Remove image'}</button>}</div></li>)}</ul>}
      {selected && <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/70 p-4" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) setSelected(null); }}><section role="dialog" aria-modal="true" aria-labelledby="policy-image-title" className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white"><header className="flex items-center justify-between gap-3 border-b border-border-default px-4 py-3"><h2 id="policy-image-title" className="truncate text-sm font-semibold text-text-primary">{selected.image.caption ?? selected.image.fileName}</h2><button type="button" onClick={() => setSelected(null)} className="min-h-10 rounded-lg bg-brand-navy px-4 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy">Close</button></header><div className="relative h-[75vh] bg-slate-100"><Image src={selected.url} alt={selected.image.caption ?? selected.image.fileName} fill unoptimized sizes="100vw" className="object-contain p-4" /></div></section></div>}
    </>
  );
}

