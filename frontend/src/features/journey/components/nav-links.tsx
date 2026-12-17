'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** Navigation links that mark the page you are on. Scrolls sideways on a phone instead of wrapping. */
export function NavLinks({ links, label }: { links: readonly (readonly [href: string, label: string])[]; label: string }) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className="-mx-1 flex min-w-0 flex-1 gap-1 overflow-x-auto px-1 py-1 [scrollbar-width:none]">
      {links.map(([href, text]) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={[
              'whitespace-nowrap rounded-full px-3 py-1.5 text-sm transition',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40',
              active ? 'bg-teal font-medium text-white' : 'text-ink/80 hover:bg-paper-deep hover:text-ink',
            ].join(' ')}
          >
            {text}
          </Link>
        );
      })}
    </nav>
  );
}
