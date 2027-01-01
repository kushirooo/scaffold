import type { Metadata } from 'next';
import { Suspense } from 'react';
import PublicShell from '@/components/public/public-shell';
import { Card, SkeletonBlock } from '@/components/ui';
import Unsubscribe from '@/components/email/unsubscribe';

export const metadata: Metadata = {
  title: 'Unsubscribe',
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
};

export default function UnsubscribePage() {
  return (
    <PublicShell>
      <div className="mx-auto max-w-xl px-4 py-12 sm:py-20">
        <Card className="text-center wrap-anywhere">
          <Suspense fallback={<SkeletonBlock label="Checking unsubscribe link…" />}>
            <Unsubscribe />
          </Suspense>
        </Card>
      </div>
    </PublicShell>
  );
}
