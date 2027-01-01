'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Mail, Megaphone } from 'lucide-react';
import { RECIPIENT_ROLES } from '@/lib/email-notifications';
import Announcements from '@/components/email/announcements';
import EmailDeliveries from '@/components/email/email-deliveries';
import { PageHeader, Segmented, SkeletonRows, pageContainerClasses } from '@/components/ui';

function AnnouncementTabs() {
  const router = useRouter();
  const deliveries = useSearchParams().get('tab') === 'deliveries';
  const [draft, setDraft] = useState({ subject: '', body: '', roles: [...RECIPIENT_ROLES] });

  return (
    <>
      <Segmented
        label="Announcement views"
        className="mb-5"
        value={deliveries ? 'deliveries' : 'announcements'}
        onChange={(tab) => router.replace(`?tab=${tab}`, { scroll: false })}
        options={[
          { value: 'announcements', label: 'Announcements', icon: <Megaphone className="hidden sm:block" aria-hidden="true" /> },
          { value: 'deliveries', label: 'Email deliveries', icon: <Mail className="hidden sm:block" aria-hidden="true" /> },
        ]}
      />
      {deliveries ? <EmailDeliveries /> : <Announcements draft={draft} onChange={setDraft} />}
    </>
  );
}

export default function AnnouncementsPage() {
  return (
    <main className={pageContainerClasses}>
      <PageHeader title="Announcements" description="Email active users and check the delivery of MARS emails." />
      <Suspense fallback={<SkeletonRows label="Loading announcements…" />}>
        <AnnouncementTabs />
      </Suspense>
    </main>
  );
}
