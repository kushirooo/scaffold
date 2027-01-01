import type { Metadata } from 'next';
import AdminGuard from '@/components/admin-guard';
import AuthGuard from '@/components/auth-guard';
import SessionProvider from '@/components/session-provider';

export const metadata: Metadata = { title: 'Public Content' };

/** Admin moderation of public pages (Sprint 4). Same shell as `/admin/expenses`. */
export default function PublicContentLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <SessionProvider>
      <AuthGuard>
        <AdminGuard>{children}</AdminGuard>
      </AuthGuard>
    </SessionProvider>
  );
}
