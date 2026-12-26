import type { ReactNode } from 'react';

/** A white card with a heading — the building block of admin pages. */
export function AdminSection({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-xl border border-line bg-surface-strong p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-xl text-ink">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Collapsed form ("+ Add …") so lists stay readable. */
export function AddPanel({ label, children, open = false }: { label: string; children: ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group rounded-xl border border-dashed border-line bg-paper/50 p-4">
      <summary className="cursor-pointer text-sm font-medium text-teal">{label}</summary>
      <div className="mt-4">{children}</div>
    </details>
  );
}
