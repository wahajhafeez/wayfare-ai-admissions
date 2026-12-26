import 'server-only';
import {
  documentListResponseSchema,
  documentSchema,
  extractionSchema,
  profileSuggestionsSchema,
  type DocumentDto,
  type ExtractionDto,
  type ProfileSuggestions,
} from '@wayfare/shared';
import { cache } from 'react';
import { ApiError } from '@/lib/api/api-error';
import { apiRequest } from '@/lib/api/client';

/** The signed-in student's documents. Call inside <Suspense> (reads the session). */
export const getMyDocuments = cache(
  async (): Promise<DocumentDto[]> => (await apiRequest('/documents', documentListResponseSchema)).documents,
);

const orNull = async <T>(load: () => Promise<T>): Promise<T | null> => {
  try {
    return await load();
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
};

/** One of the student's documents, or null if it isn't theirs / doesn't exist. */
export const getMyDocument = cache(
  (id: string): Promise<DocumentDto | null> => orNull(() => apiRequest(`/documents/${id}`, documentSchema)),
);

/** The current AI reading of a document (T4), or null if there is none yet. */
export const getExtraction = cache(
  (id: string): Promise<ExtractionDto | null> =>
    orNull(() => apiRequest(`/documents/${id}/extraction`, extractionSchema)),
);

/** What the reading would change on the linked qualification or test; null before there is a reading. */
export const getProfileChanges = cache(
  (id: string): Promise<ProfileSuggestions | null> =>
    orNull(() => apiRequest(`/documents/${id}/extraction/profile-changes`, profileSuggestionsSchema)),
);
