import Link from 'next/link';
import { Suspense, type ReactNode } from 'react';
import { SignOutButton } from '@/features/auth/components/sign-out-button';
import { getCurrentUser } from '@/lib/auth/current-user';

const LINKS = [
  ['/admin/queue', 'Queue'],
  ['/admin/sources', 'Sources'],
  ['/admin/portals', 'Portals'],
  ['/admin/universities', 'Universities'],
  ['/admin/programs', 'Programs'],
  ['/admin/attestation', 'Attestation'],
] as const;

// Each page checks the platform_admin role itself and 404s for everyone else. The navigation is
// checked too, so that 404 doesn't come wrapped in a menu naming every admin area.
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col">
      <Suspense fallback={null}>
        <AdminNav />
      </Suspense>
      {children}
    </div>
  );
}

async function AdminNav() {
  const user = await getCurrentUser();
  if (user?.role !== 'platform_admin') return null;
  return (
    <header className="border-b border-line bg-white/70">
      <nav aria-label="Admin" className="mx-auto flex w-full max-w-4xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3">
        <Link href="/admin" className="font-serif text-xl text-ink">
          Wayfare
        </Link>
        {LINKS.map(([href, label]) => (
          <Link key={href} href={href} className="text-sm text-ink/80 hover:text-ink">
            {label}
          </Link>
        ))}
        <div className="ml-auto">
          <SignOutButton />
        </div>
      </nav>
    </header>
  );
}
