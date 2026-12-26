import { Suspense } from 'react';
import { getCurrentUser } from '@/lib/auth/current-user';

/** Who is signed in, in the top bar. Reads the session, so it streams in behind its own boundary. */
export function UserChip() {
  return (
    <Suspense fallback={null}>
      <Chip />
    </Suspense>
  );
}

const ROLE_LABEL = { student: 'student', counselor: 'counselor', org_admin: 'organisation admin', platform_admin: 'admin' } as const;

async function Chip() {
  const user = await getCurrentUser();
  if (!user) return null;
  const initials = user.fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
  return (
    <div className="flex min-w-0 items-center gap-2.5 text-sm">
      <span
        aria-hidden
        className="grid size-8 shrink-0 place-items-center rounded-full bg-[linear-gradient(135deg,var(--teal),var(--brass))] text-xs font-bold text-on-teal"
      >
        {initials}
      </span>
      <span className="hidden min-w-0 truncate sm:inline">
        {user.fullName} <span className="text-ink-soft">· {ROLE_LABEL[user.role]}</span>
      </span>
    </div>
  );
}
