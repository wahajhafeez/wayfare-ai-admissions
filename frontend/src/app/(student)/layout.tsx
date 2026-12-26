import type { ReactNode } from 'react';
import { AppShell } from '@/components/layout/app-shell';

// In journey order: the nav reads top to bottom the way a student moves through the app.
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
    <AppShell
      links={LINKS}
      navLabel="Main"
      home="/dashboard"
      tagline="Your admissions journey, mapped."
      footnote="Wayfare assists; it never predicts or guarantees admission, a scholarship or a visa."
    >
      {children}
    </AppShell>
  );
}
