import 'server-only';
import { profileResponseSchema, type ProfileResponse } from '@wayfare/shared';
import { cache } from 'react';
import { apiRequest } from '@/lib/api/client';

/** The signed-in student's full profile. Call inside <Suspense> (reads the session). */
export const getMyProfile = cache(
  (): Promise<ProfileResponse> => apiRequest('/profiles/me', profileResponseSchema),
);
