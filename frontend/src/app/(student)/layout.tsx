import Link from 'next/link';
import { Suspense, type ReactNode } from 'react';
import { SignOutButton } from '@/features/auth/components/sign-out-button';
import { NavLinks } from '@/features/journey/components/nav-links';

// In journey order: the nav reads left to right the way a student moves through the app.
const LINKS = [
  ['/dashboard', 'Home'],
  ['/profile', 'Profile'],
  ['/documents', 'Documents'],
  ['/matches', 'Programs'],
  ['/roadmap', 'Roadmap'],
  ['/tasks', 'Tasks'],
] as const;

// Static chrome: no session read here, so it prerenders and each page streams its own data.
export default function StudentLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-20 focus:rounded-md focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:text-ink focus:shadow"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-10 border-b border-line bg-paper/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-4xl items-center gap-3 px-4 py-2">
          <Link href="/dashboard" className="font-serif text-xl text-ink">
            Wayfare
          </Link>
          {/* usePathname() reads the URL, so on dynamic routes the active marker streams in;
              until then the same links render without it. */}
          <Suspense
            fallback={
              <nav aria-label="Main" className="-mx-1 flex min-w-0 flex-1 gap-1 overflow-x-auto px-1 py-1 [scrollbar-width:none]">
                {LINKS.map(([href, text]) => (
                  <Link key={href} href={href} className="whitespace-nowrap rounded-full px-3 py-1.5 text-sm text-ink/80">
                    {text}
                  </Link>
                ))}
              </nav>
            }
          >
            <NavLinks links={LINKS} label="Main" />
          </Suspense>
          <SignOutButton />
        </div>
      </header>
      <div id="main" className="flex flex-1 flex-col">
        {children}
      </div>
    </div>
  );
}
