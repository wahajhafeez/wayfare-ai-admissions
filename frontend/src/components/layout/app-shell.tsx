import Link from 'next/link';
import { Suspense, type ReactNode } from 'react';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { SignOutButton } from '@/features/auth/components/sign-out-button';
import { NavLinks, type NavLinkList } from '@/features/journey/components/nav-links';
import { UserChip } from './user-chip';

type Props = {
  /** Static links: rendered at once, with a fallback while the active marker streams in. */
  links?: NavLinkList;
  /**
   * Gated navigation (admin): a server component that decides what to render after reading the
   * session. It is placed inside the shell's own Suspense boundary, so the page itself is rendered
   * exactly once and never remounts when the session resolves.
   */
  nav?: (variant: 'side' | 'pills') => ReactNode;
  /** Accessible name of the navigation ("Main", "Admin"). */
  navLabel: string;
  /** Where the wordmark goes. */
  home: string;
  /** Small line under the wordmark in the sidebar. */
  tagline?: string;
  /** Short note at the bottom of the sidebar. */
  footnote?: ReactNode;
  children: ReactNode;
};

/**
 * The glass shell every signed-in page sits in: a floating sidebar (desktop), a top bar with the
 * theme switch and the signed-in user, a scrolling pill navigation on phones, and one translucent
 * sheet of content. Static chrome: nothing here reads the session except the user chip, which
 * streams in behind its own boundary, so pages keep prerendering.
 */
export function AppShell({ links = [], nav, navLabel, home, tagline, footnote, children }: Props) {
  const navFallback = (variant: 'side' | 'pills') =>
    nav ? null : variant === 'side' ? (
      <nav aria-label={navLabel} className="flex flex-col gap-0.5">
        {links.map(([href, text]) => (
          <Link key={href} href={href} className="rounded-lg px-2.5 py-2 text-sm text-ink">
            {text}
          </Link>
        ))}
      </nav>
    ) : (
      <nav aria-label={navLabel} className="-mx-1 flex min-w-0 flex-1 gap-1.5 overflow-x-auto px-1 py-1 [scrollbar-width:none]">
        {links.map(([href, text]) => (
          <Link key={href} href={href} className="whitespace-nowrap rounded-full border border-line-strong px-3 py-1.5 text-sm text-ink">
            {text}
          </Link>
        ))}
      </nav>
    );

  return (
    <div className="flex flex-1 flex-col gap-2.5 p-2.5 md:grid md:grid-cols-[232px_1fr] md:gap-4 md:p-4">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-30 focus:rounded-md focus:bg-surface-strong focus:px-3 focus:py-2 focus:text-sm focus:text-ink focus:shadow-md"
      >
        Skip to content
      </a>

      {/* Sidebar (desktop only) */}
      <aside className="glass sticky top-4 hidden h-[calc(100vh-2rem)] flex-col gap-5 overflow-y-auto rounded-xl px-3 py-4 md:flex" aria-label="Sidebar">
        <div className="flex flex-col gap-0.5 px-2">
          <Link href={home} className="font-display text-[21px] font-bold tracking-[-0.03em] text-ink">
            Wayfare
          </Link>
          {tagline && <span className="text-xs text-ink-soft">{tagline}</span>}
        </div>
        {/* usePathname() reads the URL; on dynamic routes the active marker streams in. */}
        <Suspense fallback={navFallback('side')}>
          {nav ? nav('side') : <NavLinks links={links} label={navLabel} variant="side" />}
        </Suspense>
        {footnote && <div className="mt-auto px-2 text-xs leading-relaxed text-ink-soft">{footnote}</div>}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col gap-2.5 md:gap-3.5">
        {/* Top bar */}
        <header className="glass z-20 flex items-center gap-3 rounded-[14px] px-3 py-2 md:sticky md:top-4 md:px-4">
          <Link href={home} className="font-display text-lg font-bold tracking-[-0.03em] text-ink md:hidden">
            Wayfare
          </Link>
          <div className="ml-auto flex min-w-0 items-center gap-2.5">
            <UserChip />
            <ThemeToggle />
            <SignOutButton />
          </div>
        </header>

        {/* Phone navigation */}
        <div className="glass sticky top-2.5 z-10 rounded-[14px] px-2 md:hidden">
          <Suspense fallback={navFallback('pills')}>
            {nav ? nav('pills') : <NavLinks links={links} label={navLabel} variant="pills" />}
          </Suspense>
        </div>

        {/* Content sheet */}
        <div id="main" className="glass flex flex-1 flex-col rounded-xl">
          {children}
        </div>
      </div>
    </div>
  );
}
