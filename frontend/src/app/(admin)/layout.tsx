import Link from 'next/link';
import type { ReactNode } from 'react';
import { SignOutButton } from '@/features/auth/components/sign-out-button';

const LINKS = [
  ['/admin', 'Admin'],
  ['/admin/queue', 'Queue'],
  ['/admin/sources', 'Sources'],
  ['/admin/portals', 'Portals'],
  ['/admin/universities', 'Universities'],
  ['/admin/programs', 'Programs'],
  ['/admin/attestation', 'Attestation'],
] as const;

// Static chrome; each page checks the platform_admin role itself (and 404s for everyone else).
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-line bg-white/70">
        <nav aria-label="Admin" className="mx-auto flex w-full max-w-4xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3">
          <Link href="/admin" className="font-serif text-xl text-ink">
            Wayfare
          </Link>
          {LINKS.slice(1).map(([href, label]) => (
            <Link key={href} href={href} className="text-sm text-ink/80 hover:text-ink">
              {label}
            </Link>
          ))}
          <div className="ml-auto">
            <SignOutButton />
          </div>
        </nav>
      </header>
      {children}
    </div>
  );
}
