import type { Metadata } from 'next';
import { PublicGalleryView } from '@/components/gallery/public-gallery-view';

export const metadata: Metadata = { title: 'Portfolio' };

export default function PortfolioPage() {
  return (
    <section className="mx-auto w-full max-w-7xl space-y-7 px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      <h1 className="font-display text-5xl text-brand-navy sm:text-6xl">Project portfolio</h1>
      <PublicGalleryView />
    </section>
  );
}
