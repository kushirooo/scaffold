import type { Metadata } from 'next';
import PublicShell from '@/components/public/public-shell';
import ProjectUpdates from '@/components/public/project-updates';

export const metadata: Metadata = { title: 'Project updates' };

export default function UpdatesPage() {
  return (
    <PublicShell>
      <ProjectUpdates />
    </PublicShell>
  );
}
