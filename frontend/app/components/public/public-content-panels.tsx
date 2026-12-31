import type { ComponentType } from 'react';
import { AdminGalleryPanel } from '@/components/gallery/admin-gallery-panel';

/**
 * One panel per tab of `/admin/public-content`, keyed by the tab id in
 * `PUBLIC_CONTENT_TABS` (`lib/public-site.ts`).
 */
export const PUBLIC_CONTENT_PANELS: Readonly<Record<string, ComponentType>> = {
  gallery: AdminGalleryPanel,
};
