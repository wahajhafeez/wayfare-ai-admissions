import Link from 'next/link';

// Placeholder until the landing page is built. No product claims here.
export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-6 px-4 py-16">
      <h1 className="font-serif text-4xl text-ink">Wayfare</h1>
      <p className="text-lg text-ink/80">Know exactly where you stand — and exactly what&apos;s next.</p>
      <div className="flex gap-3">
        <Link href="/sign-up" className="rounded-md bg-teal px-4 py-2.5 text-sm font-medium text-white hover:bg-teal-strong">
          Create account
        </Link>
        <Link href="/sign-in" className="rounded-md border border-line bg-white px-4 py-2.5 text-sm font-medium text-ink hover:bg-paper-deep">
          Sign in
        </Link>
      </div>
    </main>
  );
}
