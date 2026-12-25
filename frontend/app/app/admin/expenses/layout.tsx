import type { Metadata } from 'next';
import AdminGuard from '@/components/admin-guard';
import AuthGuard from '@/components/auth-guard';
import SessionProvider from '@/components/session-provider';

export const metadata: Metadata = { title: 'Expense Approvals' };

/**
 * US08 admin expenses (`/admin/expenses`).
 *
 * Same shell as `/users`: SessionProvider restores the session, AuthGuard
 * handles the 401 redirect and the navbar, and AdminGuard keeps Workers and
 * Project Managers out (contract §6).
 */
export default function AdminExpensesLayout({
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
