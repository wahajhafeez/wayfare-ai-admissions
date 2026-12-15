'use server';

import { requireRole } from '@/lib/auth/current-user';
import { refresh } from 'next/cache';
import { z } from 'zod';
import { ApiError } from '@/lib/api/api-error';
import { apiRequest } from '@/lib/api/client';
import { formStateFromApiError, type FormState } from '@/lib/forms/form-state';

/** Adds or removes a program from the student's shortlist (the roadmap is built from it). */
export async function setShortlistAction(programId: string, on: boolean): Promise<FormState> {
  await requireRole('student'); // never rely on the page or the API alone (defence in depth)
  const id = z.uuid().safeParse(programId);
  if (!id.success) return { status: 'error', message: 'Unknown program.' };
  try {
    await apiRequest(`/matches/${id.data}/shortlist`, null, { method: on ? 'PUT' : 'DELETE' });
  } catch (error) {
    if (!(error instanceof ApiError)) console.error('[matching action]', error);
    return formStateFromApiError(error);
  }
  refresh();
  return { status: 'success' };
}
