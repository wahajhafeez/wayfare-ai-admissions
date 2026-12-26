/** Shown at once while a student page loads, so a click never looks like nothing happened. */
export default function Loading() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8" aria-busy="true">
      <p className="sr-only" role="status">
        Loading…
      </p>
      <div className="h-9 w-64 animate-pulse rounded-md bg-paper-deep motion-reduce:animate-none" />
      <div className="h-28 animate-pulse rounded-xl bg-paper-deep motion-reduce:animate-none" />
      <div className="h-44 animate-pulse rounded-xl bg-paper-deep motion-reduce:animate-none" />
    </main>
  );
}
