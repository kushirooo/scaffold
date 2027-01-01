import type { Metadata } from 'next';
import AuthGuard from '@/components/auth-guard';
import SessionProvider from '@/components/session-provider';

export const metadata: Metadata = { title: 'Notification settings' };

export default function NotificationSettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <AuthGuard>{children}</AuthGuard>
    </SessionProvider>
  );
}
