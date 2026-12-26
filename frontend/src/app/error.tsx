'use client';

import { useEffect } from 'react';

/** Shown when a page fails to load (for example, the API is unreachable). Never shows internals. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error('[page error]', error.digest ?? error.message);
  }, [error]);
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-start gap-4 px-4 py-16">
      <h1 className="font-display text-3xl text-ink">This page didn’t load</h1>
      <p className="text-ink/80">
        Nothing was lost. Wayfare couldn’t reach its server just now — try again in a moment.
      </p>
      {error.digest && <p className="font-mono text-xs text-ink/60">Reference: {error.digest}</p>}
      <button
        type="button"
        onClick={reset}
        className="rounded-md bg-teal px-4 py-2.5 text-sm font-medium text-on-teal hover:bg-teal-strong focus-visible:ring-2 focus-visible:ring-teal/40"
      >
        Try again
      </button>
    </main>
  );
}
