'use client';

import { useState } from 'react';
import { Settings } from 'lucide-react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { logout } from '@/services/authService';
import { isAdminRole, roleLabel } from '@/lib/user-admin';
import { cx } from '@/lib/cx';
import { Avatar, Button, iconButtonClasses } from '@/components/ui';
import type { CurrentUser } from '@/types/auth';
import MobileNavbar from './mobile-navbar';
import NotificationsBell from './notifications-bell';

interface NavbarProps {
  user: CurrentUser;
}

/** X3: the active link is a navy-tinted pill; the others are muted with a navy hover. */
function navLinkClasses(active: boolean) {
  return cx(
    'inline-flex h-9 items-center whitespace-nowrap rounded-control px-3 text-sm font-medium transition-colors',
    active ? 'bg-brand-navy/10 text-brand-navy' : 'text-muted hover:bg-brand-navy/10 hover:text-brand-navy',
  );
}

export default function Navbar({ user }: NavbarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
    } catch {
      // Even if the session already expired (401), still return to /login
    } finally {
      router.replace('/login');
      router.refresh();
    }
  };

  const links = [
    { href: '/dashboard', label: 'Dashboard', active: pathname === '/dashboard', show: true },
    {
      href: '/projects',
      label: 'Projects',
      active: pathname.startsWith('/projects'),
      show: user.role === 'PROJECT_MANAGER',
    },
    {
      href: '/equipment',
      label: 'Equipment',
      active: pathname === '/equipment' || pathname.startsWith('/equipment/'),
      show: user.role === 'PROJECT_MANAGER',
    },
    {
      href: '/policies',
      label: 'Policies',
      active: pathname === '/policies' || pathname.startsWith('/policies/'),
      show: user.role !== 'VIEWER',
    },
    {
      href: '/assistant/escalations',
      label: 'Escalations',
      active: pathname.startsWith('/assistant/escalations'),
      show: user.role === 'ADMIN',
    },
    {
      // US02 AC5: the admin user-management route is only linked for admins.
      href: '/users',
      label: 'Users',
      active: pathname === '/users' || pathname.startsWith('/users/'),
      show: isAdminRole(user.role),
    },
    {
      href: '/admin/expenses',
      label: 'Expenses',
      active: pathname === '/admin/expenses' || pathname.startsWith('/admin/expenses/'),
      show: isAdminRole(user.role),
    },
    {
      href: '/admin/public-content',
      label: 'Public Content',
      active: pathname.startsWith('/admin/public-content'),
      show: isAdminRole(user.role),
    },
    {
      href: '/admin/announcements',
      label: 'Announcements',
      active: pathname === '/admin/announcements',
      show: isAdminRole(user.role),
    },
  ].filter((link) => link.show);

  return (
    <>
      <header className="sticky top-0 z-10 hidden border-b border-edge bg-surface xl:block">
        {/* Same width and side padding as pageContainerClasses so the edges line up (L1, L2). */}
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-6">
            <Link href="/dashboard" className="flex shrink-0 items-center transition-opacity hover:opacity-80">
              <Image
                src="/raf-consult-logo.png"
                alt="Raf Consult"
                width={120}
                height={32}
                className="h-8 w-auto object-contain"
                priority
              />
            </Link>

            <nav aria-label="Main navigation" className="flex items-center gap-1">
              {links.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={link.active ? 'page' : undefined}
                  className={navLinkClasses(link.active)}
                >
                  {link.label}
                </Link>
              ))}
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-3">
            <div className="flex items-center">
              <NotificationsBell />
              <Link
                href="/settings/notifications"
                title="Notification settings"
                aria-label="Notification settings"
                aria-current={pathname === '/settings/notifications' ? 'page' : undefined}
                className={iconButtonClasses('plain', 'aria-[current=page]:bg-brand-navy/10')}
              >
                <Settings aria-hidden="true" />
              </Link>
            </div>
            {user ? (
              <div className="flex items-center gap-3">
                <Avatar name={user.fullName} />
                <div className="min-w-0 max-w-32">
                  <p className="truncate text-sm font-semibold text-ink">{user.fullName}</p>
                  <p className="truncate text-xs text-muted">{roleLabel(user.role)}</p>
                </div>
              </div>
            ) : null}

            <Button variant="secondary" size="compact" onClick={handleLogout} loading={loggingOut}>
              {loggingOut ? 'Logging Out…' : 'Log Out'}
            </Button>
          </div>
        </div>
      </header>
      <MobileNavbar user={user} />
    </>
  );
}
