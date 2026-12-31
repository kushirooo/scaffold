'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { fetchAttachment } from '@/services/attachmentService';
import type { GalleryImage } from '@/types/gallery';

export function GalleryImagePreview({ image }: { image: GalleryImage }) {
  const [preview, setPreview] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    let active = true;
    let objectUrl: string | undefined;
    void fetchAttachment(image.id)
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setPreview(objectUrl);
      })
      .catch(() => { if (active) setPreview(null); });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [image.id]);

  return (
    <div className="relative grid aspect-[4/3] w-full place-items-center overflow-hidden rounded-control bg-canvas text-center text-xs text-muted">
      {preview ? (
        <Image src={preview} alt={image.caption ?? image.fileName} fill unoptimized sizes="(max-width: 639px) 100vw, 280px" className="object-contain" />
      ) : (
        <span role="status" className="px-2">{preview === null ? 'Image preview unavailable' : 'Loading preview…'}</span>
      )}
    </div>
  );
}
