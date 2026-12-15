---
name: frontend-feature
description: Step-by-step recipe for adding a page, form or server action to the Wayfare Next.js app the way the existing code does it — shared schema, data.ts, actions.ts, form-data.ts, Suspense page with requireRole, ActionForm fields, SourceBadge, nav link, tests and typecheck. Use when building or changing any screen in frontend/.
---

# Adding a frontend feature — Wayfare

Precondition: the API endpoint exists and its request/response schemas are exported from
`@wayfare/shared` (rebuilt: `pnpm run build:shared`). If not, do the backend first (skill `backend-feature`).

## 1. Data read — `src/features/<domain>/data.ts`
```ts
import 'server-only';
import { thingSchema } from '@wayfare/shared';
import { cache } from 'react';
import { apiRequest } from '@/lib/api/client';

export const getThing = cache((id: string) => apiRequest(`/things/${id}`, thingSchema));
```
Never `as`-cast responses; the schema parses them. `ApiError` (status, code, details) is thrown on failure.

## 2. Page — `src/app/(student|admin)/…/page.tsx`
```tsx
export const metadata: Metadata = { title: 'Thing' };

export default function ThingPage(props: PageProps<'/things/[id]'>) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8">
      <h1 className="font-serif text-3xl text-ink">Thing</h1>
      <Suspense fallback={<p className="text-ink/60">Loading…</p>}>
        <Thing params={props.params} />
      </Suspense>
    </main>
  );
}

async function Thing({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireRole('student');         // or 'platform_admin' — inside Suspense (cookies are dynamic)
  const thing = await getThing(id);
  return /* row-cards, StatusTag, SourceBadge for every fact */;
}
```
Add the nav link in `(student)/layout.tsx` or the `LINKS` array in `(admin)/layout.tsx`.

## 3. Mutation — `form-data.ts` + `actions.ts`
- `form-data.ts`: pure `thingFromForm(fd)` using `str/num/strOrNull/numOrNull/all` from
  `features/catalog/form-data.ts`. Empty optional → `null`; empty list conditions → omitted.
- `actions.ts` (`'use server'`):
```ts
export async function saveThingAction(id: string | null, _prev: FormState, fd: FormData): Promise<FormState> {
  const checked = validateForApi(thingInputSchema, thingFromForm(fd));   // validates, sends the INPUT
  if (!checked.ok) return { status: 'error', message: 'Please check the highlighted fields.', fieldErrors: checked.fieldErrors };
  try {
    await apiRequest(id ? `/things/${id}` : '/things', null, { method: id ? 'PUT' : 'POST', body: checked.body });
  } catch (error) {
    if (!(error instanceof ApiError)) console.error('[thing action]', error);
    return formStateFromApiError(error);
  }
  refresh();                              // from 'next/cache'
  return { status: 'success' };
}
```
- Validate ids from the client with `z.uuid()` before building paths.
- Expensive/charging calls: pass `headers: { 'Idempotency-Key': key }` with a key rendered server-side.
- Redirect only to in-app paths or the provider's `https://` URL.

## 4. Form UI
Admin/server-rendered: `<ActionForm action={saveThingAction.bind(null, id)} submitLabel="Save">` with
`FormText`, `FormSelect`, `FormTextarea`, `FormCheckbox`, `FormCheckboxes`, `SourceSelect` (field names
must match the keys in `fieldErrors`). Small interactive bits: a `'use client'` leaf using
`useTransition` + the action (see `features/roadmap/components/client-buttons.tsx`).

## 5. Tests and checks
- `src/features/<domain>/<domain>.test.ts`: form-data shaping + `validateForApi` with the real shared schema
  (happy path, a field error landing on the right field, empty optional → null).
- `pnpm --filter @wayfare/frontend run typecheck && pnpm --filter @wayfare/frontend run lint && pnpm --filter @wayfare/frontend run test`, then
  `pnpm --filter @wayfare/frontend run build` for anything touching routes or Suspense.
- Copy check: no "% chance", no "guaranteed"; facts show sources; estimates say estimate.
- Update `.claude/docs/FEATURE_MAP.md` (new route) and `docs/IMPLEMENTATION_PROGRESS.md`.
