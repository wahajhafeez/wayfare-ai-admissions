import 'server-only';
import { matchDetailSchema, matchesResponseSchema, type MatchDetail } from '@wayfare/shared';
import { cache } from 'react';
import { ApiError } from '@/lib/api/api-error';
import { apiRequest } from '@/lib/api/client';

/** Call inside <Suspense> (reads the session). */
export const getMatches = cache(() => apiRequest('/matches', matchesResponseSchema));

export const getMatch = cache(async (programId: string): Promise<MatchDetail | null> => {
  try {
    return await apiRequest(`/matches/${programId}`, matchDetailSchema);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
});
