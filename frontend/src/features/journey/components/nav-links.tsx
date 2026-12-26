'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export type NavLinkList = readonly (readonly [href: string, label: string])[];

/**
 * Navigation links that mark the page you are on.
 * `side`: the vertical list in the glass sidebar (desktop). `pills`: one scrolling row (phones).
 */
export function NavLinks({ links, label, variant = 'pills' }: { links: NavLinkList; label: string; variant?: 'side' | 'pills' }) {
  const pathname = usePathname();
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  if (variant === 'side') {
    return (
      <nav aria-label={label} className="flex flex-col gap-0.5">
        {links.map(([href, text]) => {
          const active = isActive(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={[
                'flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm transition',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40',
                active
                  ? 'bg-teal font-semibold text-on-teal shadow-[0_6px_16px_color-mix(in_srgb,var(--teal)_35%,transparent)]'
                  : 'text-ink hover:bg-teal-tint',
              ].join(' ')}
            >
              {text}
            </Link>
          );
        })}
      </nav>
    );
  }

  return (
    <nav aria-label={label} className="-mx-1 flex min-w-0 flex-1 gap-1.5 overflow-x-auto px-1 py-1 [scrollbar-width:none]">
      {links.map(([href, text]) => {
        const active = isActive(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={[
              'whitespace-nowrap rounded-full border px-3 py-1.5 text-sm transition',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40',
              active ? 'border-teal bg-teal font-medium text-on-teal' : 'border-line-strong text-ink hover:bg-teal-tint',
            ].join(' ')}
          >
            {text}
          </Link>
        );
      })}
    </nav>
  );
}
