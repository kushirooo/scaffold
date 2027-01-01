'use client';

import { Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { PUBLIC_CONTENT_PANELS } from '@/components/public/public-content-panels';
import { EmptyState, PageHeader, Segmented, pageContainerClasses } from '@/components/ui';
import { PUBLIC_CONTENT_TABS, resolvePublicContentTab } from '@/lib/public-site';

function PublicContentTabs() {
  const router = useRouter();
  const active = resolvePublicContentTab(useSearchParams().get('tab'));
  const Panel = active === null ? undefined : PUBLIC_CONTENT_PANELS[active];

  if (active === null || !Panel) {
    return <EmptyState title="Nothing to review yet." />;
  }

  return (
    <>
      <Segmented
        label="Public content views"
        value={active}
        onChange={(id) => router.replace(`?tab=${id}`, { scroll: false })}
        options={PUBLIC_CONTENT_TABS.map((tab) => ({ value: tab.id, label: tab.label }))}
        className="mb-4"
      />
      <Panel />
    </>
  );
}

export default function PublicContentPage() {
  return (
    <main className={pageContainerClasses}>
      <PageHeader title="Public Content" />
      <Suspense fallback={null}>
        <PublicContentTabs />
      </Suspense>
    </main>
  );
}
