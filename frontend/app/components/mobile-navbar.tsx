'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Menu, X } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { logout } from '@/services/authService';
import { isAdminRole, roleLabel } from '@/lib/user-admin';
import { cx } from '@/lib/cx';
import { Button, IconButton, getInitials } from '@/components/ui';
import type { CurrentUser } from '@/types/auth';
import NotificationsBell from './notifications-bell';

interface MobileNavbarProps {
  user: CurrentUser;
}

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function MobileNavbar({ user }: MobileNavbarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);

  const closeMenu = useCallback(() => {
    setOpen(false);
    menuButtonRef.current?.focus();
  }, []);

  // While open: lock page scroll, move focus into the drawer, close on Esc,
  // keep Tab inside the drawer, and close if the viewport grows to desktop size.
  useEffect(() => {
    if (!open) return;

    const frame = requestAnimationFrame(() => closeButtonRef.current?.focus());
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeMenu();
        return;
      }
      if (e.key !== 'Tab' || !panelRef.current) return;
      const items = panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    const desktop = window.matchMedia('(min-width: 1280px)');
    const onBreakpoint = (e: MediaQueryListEvent) => {
      if (e.matches) setOpen(false);
    };

    document.addEventListener('keydown', onKeyDown);
    desktop.addEventListener('change', onBreakpoint);
    return () => {
      cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
      desktop.removeEventListener('change', onBreakpoint);
    };
  }, [open, closeMenu]);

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
    {
      href: '/settings/notifications',
      label: 'Notification settings',
      active: pathname === '/settings/notifications',
      show: true,
    },
  ].filter((link) => link.show);

  return (
    <>
      <header className="sticky top-0 z-10 border-b border-edge bg-surface xl:hidden">
        <div className="flex h-16 items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/dashboard" className="flex items-center transition-opacity hover:opacity-80">
            <Image
              src="/raf-consult-logo.png"
              alt="Raf Consult"
              width={120}
              height={32}
              className="h-8 w-auto object-contain"
              priority
            />
          </Link>

          <div className="flex items-center gap-1">
            <NotificationsBell />
            <IconButton
              ref={menuButtonRef}
              label="Open menu"
              onClick={() => setOpen(true)}
              aria-expanded={open}
              aria-controls="mobile-menu"
            >
              <Menu aria-hidden="true" />
            </IconButton>
          </div>
        </div>
      </header>

      {/* Backdrop */}
      <div
        aria-hidden="true"
        onClick={closeMenu}
        className={cx(
          'fixed inset-0 z-50 bg-scrim transition-opacity duration-200 motion-reduce:transition-none xl:hidden',
          open ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
      />

      {/* Sidebar drawer */}
      <aside
        ref={panelRef}
        id="mobile-menu"
        role="dialog"
        aria-modal="true"
        aria-label="Main menu"
        className={cx(
          'surface-dark fixed inset-y-0 right-0 z-50 flex w-72 max-w-[85vw] flex-col bg-brand-navy text-white shadow-modal transition-[transform,visibility] duration-200 motion-reduce:transition-none xl:hidden',
          open ? 'visible translate-x-0' : 'invisible translate-x-full',
        )}
      >
        <div className="flex items-center justify-between px-6 pt-4">
          <p className="text-base font-semibold text-white/80">Menu</p>
          <IconButton ref={closeButtonRef} label="Close menu" variant="on-dark" onClick={closeMenu} className="-mr-2">
            <X aria-hidden="true" />
          </IconButton>
        </div>

        <div className="mx-6 mt-4 flex items-center gap-3 rounded-tile border border-white/15 bg-white/5 p-3">
          <span
            aria-hidden="true"
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-avatar border border-white/30 text-base font-semibold"
          >
            {getInitials(user.fullName)}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{user.fullName}</p>
            <p className="truncate text-xs text-white/80">{roleLabel(user.role)}</p>
          </div>
        </div>

        <nav aria-label="Main navigation" className="mt-6 flex-1 space-y-2 overflow-y-auto px-6">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={() => setOpen(false)}
              aria-current={link.active ? 'page' : undefined}
              className={cx(
                'flex h-11 items-center rounded-control px-4 text-sm font-medium transition-colors',
                link.active ? 'bg-white text-brand-navy' : 'text-white hover:bg-white/15',
              )}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="border-t border-white/15 px-6 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          <Button variant="secondary" className="w-full" onClick={handleLogout} loading={loggingOut}>
            {loggingOut ? 'Logging Out…' : 'Log Out'}
          </Button>
        </div>
      </aside>
    </>
  );
}
