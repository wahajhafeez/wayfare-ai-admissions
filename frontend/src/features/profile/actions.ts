'use server';

import { requireRole } from '@/lib/auth/current-user';
import {
  educationRecordInputSchema,
  educationRecordSchema,
  profilePlansInputSchema,
  profileResponseSchema,
  testScoreInputSchema,
  testScoreSchema,
} from '@wayfare/shared';
import { refresh } from 'next/cache';
import { z } from 'zod';
import { ApiError } from '@/lib/api/api-error';
import { apiRequest } from '@/lib/api/client';
import { formStateFromApiError, validateForApi, type FormState } from '@/lib/forms/form-state';
import { educationRecordFromForm, plansFromForm, testScoreFromForm } from './form-data';

// The API re-authorizes every call; actions never trust ids from the form beyond shape-checking.
const optionalId = (fd: FormData) => {
  const parsed = z.uuid().safeParse(fd.get('id'));
  return parsed.success ? parsed.data : null;
};

async function run(fn: () => Promise<unknown>): Promise<FormState> {
  try {
    await fn();
  } catch (error) {
    if (!(error instanceof ApiError)) console.error('[profile action]', error);
    return formStateFromApiError(error);
  }
  refresh(); // re-render the page with fresh data from the API
  return { status: 'success' };
}

export async function savePlansAction(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireRole('student'); // never rely on the page or the API alone (defence in depth)
  const checked = validateForApi(profilePlansInputSchema, plansFromForm(fd));
  if (!checked.ok) return { status: 'error', fieldErrors: checked.fieldErrors };
  return run(() => apiRequest('/profiles/me', profileResponseSchema, { method: 'PUT', body: checked.body }));
}

export async function saveEducationRecordAction(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireRole('student'); // never rely on the page or the API alone (defence in depth)
  const checked = validateForApi(educationRecordInputSchema, educationRecordFromForm(fd));
  if (!checked.ok) return { status: 'error', fieldErrors: checked.fieldErrors };
  const id = optionalId(fd);
  return run(() =>
    id
      ? apiRequest(`/profiles/me/education-records/${id}`, educationRecordSchema, { method: 'PUT', body: checked.body })
      : apiRequest('/profiles/me/education-records', educationRecordSchema, { method: 'POST', body: checked.body }),
  );
}

export async function deleteEducationRecordAction(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireRole('student'); // never rely on the page or the API alone (defence in depth)
  const id = optionalId(fd);
  if (!id) return { status: 'error', message: 'That qualification no longer exists.' };
  return run(() => apiRequest(`/profiles/me/education-records/${id}`, null, { method: 'DELETE' }));
}

export async function saveTestScoreAction(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireRole('student'); // never rely on the page or the API alone (defence in depth)
  const checked = validateForApi(testScoreInputSchema, testScoreFromForm(fd));
  if (!checked.ok) return { status: 'error', fieldErrors: checked.fieldErrors };
  const id = optionalId(fd);
  return run(() =>
    id
      ? apiRequest(`/profiles/me/test-scores/${id}`, testScoreSchema, { method: 'PUT', body: checked.body })
      : apiRequest('/profiles/me/test-scores', testScoreSchema, { method: 'POST', body: checked.body }),
  );
}

export async function deleteTestScoreAction(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireRole('student'); // never rely on the page or the API alone (defence in depth)
  const id = optionalId(fd);
  if (!id) return { status: 'error', message: 'That test no longer exists.' };
  return run(() => apiRequest(`/profiles/me/test-scores/${id}`, null, { method: 'DELETE' }));
}
