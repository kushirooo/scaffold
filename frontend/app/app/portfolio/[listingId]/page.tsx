import { Suspense } from 'react';
import { PublicGalleryDetail } from '@/components/gallery/public-gallery-detail';

async function ProjectDetail({ params }: { params: Promise<{ listingId: string }> }) {
  const { listingId } = await params;
  return <PublicGalleryDetail key={listingId} listingId={listingId} />;
}

export default function PortfolioDetailPage({ params }: { params: Promise<{ listingId: string }> }) {
  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      <Suspense fallback={<p role="status" className="text-sm text-muted">Loading project…</p>}>
        <ProjectDetail params={params} />
      </Suspense>
    </section>
  );
}
