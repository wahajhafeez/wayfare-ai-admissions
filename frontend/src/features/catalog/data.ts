import 'server-only';
import {
  countrySchema,
  pageSchema,
  portalSchema,
  programDetailSchema,
  programSummarySchema,
  sourceSchema,
  universitySchema,
  verificationLogSchema,
  verificationQueueSchema,
  type ProgramDetail,
  type Source,
  type University,
} from '@wayfare/shared';
import { cache } from 'react';
import { ApiError } from '@/lib/api/api-error';
import { apiRequest } from '@/lib/api/client';

// Admin catalog reads. All call the session, so render them inside <Suspense> (cacheComponents).

const orNull = async <T>(load: () => Promise<T>): Promise<T | null> => {
  try {
    return await load();
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) return null;
    throw error;
  }
};

const query = (params: Record<string, string | undefined>) => {
  const q = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => !!e[1]));
  return q.size ? `?${q}` : '';
};

export const listSources = cache((stale?: 'true' | 'false', cursor?: string) =>
  apiRequest(`/admin/sources${query({ stale, cursor, limit: '100' })}`, pageSchema(sourceSchema)),
);

export const getSource = cache(
  (id: string): Promise<Source | null> => orNull(() => apiRequest(`/admin/sources/${id}`, sourceSchema)),
);

export const listCountries = cache(() => apiRequest('/admin/countries', countrySchema.array()));
export const listPortals = cache(() => apiRequest('/admin/application-portals', portalSchema.array()));

export const listUniversities = cache((country?: string, cursor?: string) =>
  apiRequest(`/admin/universities${query({ country, cursor, limit: '100' })}`, pageSchema(universitySchema)),
);

export const getUniversity = cache(
  (id: string): Promise<University | null> => orNull(() => apiRequest(`/admin/universities/${id}`, universitySchema)),
);

export const listPrograms = cache(
  (filters: { country?: string; status?: string; universityId?: string; cursor?: string }) =>
    apiRequest(`/admin/programs${query({ ...filters, limit: '100' })}`, pageSchema(programSummarySchema)),
);

export const getProgram = cache(
  (id: string): Promise<ProgramDetail | null> => orNull(() => apiRequest(`/admin/programs/${id}`, programDetailSchema)),
);

export const getVerificationQueue = cache(() => apiRequest('/admin/verification-queue', verificationQueueSchema));

export const getSourceLogs = cache((id: string) => apiRequest(`/admin/sources/${id}/logs`, verificationLogSchema.array()));
