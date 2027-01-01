import type { Metadata } from 'next';
import AdminGuard from '@/components/admin-guard';
import AuthGuard from '@/components/auth-guard';
import SessionProvider from '@/components/session-provider';

export const metadata: Metadata = { title: 'Announcements' };

export default function AnnouncementsLayout({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <AuthGuard>
        <AdminGuard>{children}</AdminGuard>
      </AuthGuard>
    </SessionProvider>
  );
}
