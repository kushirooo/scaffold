import { Suspense, type ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { buttonClasses } from '@/components/ui';
import PublicNav, { PublicNavLinks } from './public-nav';

/**
 * Header and footer of every page that needs no sign-in. It never reads the
 * session, so signed-in and signed-out visitors see the same page.
 */
export default function PublicShell({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <header className="border-b border-edge bg-surface">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 sm:px-6 lg:px-8">
          <Link href="/" className="flex shrink-0 items-center transition-opacity hover:opacity-80">
            <Image
              src="/raf-consult-logo.png"
              alt="Raf Consult home"
              width={67}
              height={56}
              className="h-10 w-auto object-contain"
              priority
            />
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <Suspense fallback={<PublicNavLinks />}>
              <PublicNav />
            </Suspense>
            <Link href="/login" className={buttonClasses({ variant: 'secondary' })}>
              Staff Log In
            </Link>
          </div>
        </div>
      </header>

      <main id="main" className="flex-1">
        {children}
      </main>

      <footer className="surface-dark bg-dark-surface">
        <div className="mx-auto w-full max-w-7xl px-4 py-8 text-sm text-white/80 sm:px-6 lg:px-8">
          <p className="font-semibold text-white">Raf Consult</p>
          <p className="mt-1">Project Management System</p>
        </div>
      </footer>
    </div>
  );
}
