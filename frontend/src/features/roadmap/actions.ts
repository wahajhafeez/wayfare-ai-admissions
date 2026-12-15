'use server';

import { requireRole } from '@/lib/auth/current-user';
import { roadmapTaskSchema, taskStatusSchema } from '@wayfare/shared';
import { refresh } from 'next/cache';
import { z } from 'zod';
import { ApiError } from '@/lib/api/api-error';
import { apiRequest } from '@/lib/api/client';
import { formStateFromApiError, type FormState } from '@/lib/forms/form-state';

const fail = (error: unknown): FormState => {
  if (!(error instanceof ApiError)) console.error('[roadmap action]', error);
  return formStateFromApiError(error);
};

/** Builds or rebuilds the roadmap from the shortlist; progress on unchanged tasks is kept. */
export async function generateRoadmapAction(): Promise<FormState> {
  await requireRole('student'); // never rely on the page or the API alone (defence in depth)
  try {
    await apiRequest('/roadmap', null, { method: 'POST' });
  } catch (error) {
    return fail(error);
  }
  refresh();
  return { status: 'success' };
}

export async function setTaskStatusAction(taskId: string, status: string): Promise<FormState> {
  await requireRole('student'); // never rely on the page or the API alone (defence in depth)
  const id = z.uuid().safeParse(taskId);
  const s = taskStatusSchema.safeParse(status);
  if (!id.success || !s.success) return { status: 'error', message: 'Unknown task or status.' };
  try {
    await apiRequest(`/roadmap/tasks/${id.data}`, roadmapTaskSchema, { method: 'PATCH', body: { status: s.data } });
  } catch (error) {
    return fail(error);
  }
  refresh();
  return { status: 'success' };
}
