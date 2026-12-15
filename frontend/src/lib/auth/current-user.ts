import 'server-only';
import { meResponseSchema, type PublicUser, type UserRole } from '@wayfare/shared';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import { ApiError } from '@/lib/api/api-error';
import { apiRequest } from '@/lib/api/client';
import { getSessionToken } from './session-cookie';

/**
 * Data Access Layer for the session. Reads cookies, so callers must render inside <Suspense>
 * (cacheComponents). Deduplicated per request; the API stays the authority on every call.
 */
export const getCurrentUser = cache(async (): Promise<PublicUser | null> => {
  if (!(await getSessionToken())) return null;
  try {
    return (await apiRequest('/auth/me', meResponseSchema)).user;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null; // expired or revoked
    throw error;
  }
});

export async function requireUser(): Promise<PublicUser> {
  const user = await getCurrentUser();
  if (!user) redirect('/sign-in');
  return user;
}

/** Hides role-gated pages entirely (404) rather than revealing they exist. */
export async function requireRole(...roles: [UserRole, ...UserRole[]]): Promise<PublicUser> {
  const user = await requireUser();
  if (!roles.includes(user.role)) notFound();
  return user;
}
