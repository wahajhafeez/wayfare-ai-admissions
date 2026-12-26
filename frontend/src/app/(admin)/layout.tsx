import type { ReactNode } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { NavLinks } from '@/features/journey/components/nav-links';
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
// checked too, so that 404 doesn't come wrapped in a menu naming every admin area. The page is
// rendered once, outside that check: only the menu waits for the session.
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <AppShell nav={(variant) => <AdminNav variant={variant} />} navLabel="Admin" home="/admin">
      {children}
    </AppShell>
  );
}

async function AdminNav({ variant }: { variant: 'side' | 'pills' }) {
  const user = await getCurrentUser();
  if (user?.role !== 'platform_admin') return null;
  if (variant === 'pills') return <NavLinks links={LINKS} label="Admin" variant="pills" />;
  return (
    <>
      <p className="-mt-3 px-2 text-xs text-ink-soft">Verification desk</p>
      <NavLinks links={LINKS} label="Admin" variant="side" />
      <p className="mt-auto px-2 text-xs leading-relaxed text-ink-soft">
        Every fact needs an official source. Conflicts are flagged, never resolved automatically.
      </p>
    </>
  );
}
