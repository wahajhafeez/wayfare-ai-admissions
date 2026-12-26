import Link from 'next/link';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The `cursor` search param, only when it looks like the id the API hands out. */
export const pickCursor = (value: unknown): string | undefined =>
  typeof value === 'string' && UUID.test(value) ? value : undefined;

/**
 * Cursor paging for admin lists (the API returns at most 100 rows and a `nextCursor`). Forward only,
 * plus a way back to the first page; filters stay in the URL through `href`.
 */
export function Pager({
  cursor,
  nextCursor,
  href,
  shown,
}: {
  cursor: string | undefined;
  nextCursor: string | null;
  /** Builds the page URL for a cursor (undefined = first page), keeping the current filters. */
  href: (cursor: string | undefined) => string;
  shown: number;
}) {
  if (!cursor && !nextCursor) return null;
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3 text-sm">
      <span className="text-ink-soft">
        {shown} on this page{cursor ? ' · continued' : ''}
      </span>
      <div className="flex gap-4">
        {cursor && (
          <Link href={href(undefined)} className="font-medium text-teal hover:underline">
            ← First page
          </Link>
        )}
        {nextCursor && (
          <Link href={href(nextCursor)} className="font-medium text-teal hover:underline">
            Next page →
          </Link>
        )}
      </div>
    </nav>
  );
}
