'use server';

import { requireRole } from '@/lib/auth/current-user';
import {
  analyzeDocumentResponseSchema,
  applyExtractionRequestSchema,
  applyExtractionResponseSchema,
  createUploadRequestSchema,
  createUploadResponseSchema,
  documentSchema,
  extractionSchema,
  type CreateUploadRequest,
} from '@wayfare/shared';
import { refresh } from 'next/cache';
import { z } from 'zod';
import { ApiError } from '@/lib/api/api-error';
import { apiRequest } from '@/lib/api/client';
import { fieldErrorsFromZod, formStateFromApiError, type FormState } from '@/lib/forms/form-state';

export type StartUploadResult =
  | { ok: true; documentId: string; url: string; headers: Record<string, string> }
  | { ok: false; message: string; fieldErrors?: Record<string, string> };

export type CompleteUploadResult = { ok: true } | { ok: false; message: string };

const errorMessage = (error: unknown, fallback: string) => {
  if (error instanceof ApiError) return error.message;
  console.error('[documents action]', error);
  return fallback;
};

/** Step 1: register the upload and get a short-lived signed URL for the browser to PUT to. */
export async function startUploadAction(input: CreateUploadRequest): Promise<StartUploadResult> {
  await requireRole('student'); // never rely on the page or the API alone (defence in depth)
  const parsed = createUploadRequestSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: 'Please check the highlighted fields.', fieldErrors: fieldErrorsFromZod(parsed.error) };
  }
  try {
    const res = await apiRequest('/documents', createUploadResponseSchema, { method: 'POST', body: parsed.data });
    return { ok: true, documentId: res.document.id, url: res.upload.url, headers: res.upload.headers };
  } catch (error) {
    return { ok: false, message: errorMessage(error, "We couldn't start the upload. Please try again.") };
  }
}

/** Step 3: ask the API to verify what actually arrived in storage. */
export async function completeUploadAction(documentId: string): Promise<CompleteUploadResult> {
  await requireRole('student'); // never rely on the page or the API alone (defence in depth)
  const id = z.uuid().safeParse(documentId);
  if (!id.success) return { ok: false, message: 'Unknown upload.' };
  try {
    await apiRequest(`/documents/${id.data}/complete`, documentSchema, { method: 'POST' });
  } catch (error) {
    refresh();
    return { ok: false, message: errorMessage(error, "We couldn't check your file. Please try again.") };
  }
  refresh();
  return { ok: true };
}

/** Cleans up after a failed PUT so it doesn't count toward the document limit. */
export async function discardUploadAction(documentId: string): Promise<void> {
  await requireRole('student'); // never rely on the page or the API alone (defence in depth)
  const id = z.uuid().safeParse(documentId);
  if (!id.success) return;
  try {
    await apiRequest(`/documents/${id.data}`, null, { method: 'DELETE' });
  } catch {
    // Best effort: the API also discards stale pending uploads on the next upload.
  }
}

export async function deleteDocumentAction(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireRole('student'); // never rely on the page or the API alone (defence in depth)
  const id = z.uuid().safeParse(fd.get('id'));
  if (!id.success) return { status: 'error', message: 'That document no longer exists.' };
  try {
    await apiRequest(`/documents/${id.data}`, null, { method: 'DELETE' });
  } catch (error) {
    if (!(error instanceof ApiError)) console.error('[deleteDocumentAction]', error);
    return formStateFromApiError(error);
  }
  refresh();
  return { status: 'success' };
}

/** Starts the AI reader. Consent is the checkbox; the API refuses without it too. */
export async function analyzeDocumentAction(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireRole('student'); // never rely on the page or the API alone (defence in depth)
  const id = z.uuid().safeParse(fd.get('id'));
  if (!id.success) return { status: 'error', message: 'That document no longer exists.' };
  if (fd.get('consent') !== 'on') {
    return { status: 'error', message: 'Please tick the box to let Wayfare read this document.', fieldErrors: { consent: 'Required' } };
  }
  try {
    await apiRequest(`/documents/${id.data}/analyze`, analyzeDocumentResponseSchema, { method: 'POST', body: { consent: true } });
  } catch (error) {
    if (error instanceof ApiError && (error.code === 'RATE_LIMITED' || error.code === 'UNSUPPORTED_FILE')) {
      return { status: 'error', message: error.message };
    }
    if (!(error instanceof ApiError)) console.error('[analyzeDocumentAction]', error);
    return formStateFromApiError(error);
  }
  refresh();
  return { status: 'success' };
}

/** Student confirms (unchanged value) or corrects one field the AI read. Empty = not on the document. */
export async function reviewFieldAction(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireRole('student'); // never rely on the page or the API alone (defence in depth)
  const id = z.uuid().safeParse(fd.get('id'));
  const key = fd.get('key');
  const raw = fd.get('value');
  if (!id.success || typeof key !== 'string' || typeof raw !== 'string') {
    return { status: 'error', message: 'Something went wrong. Please reload the page.' };
  }
  const value = raw.trim() === '' ? null : raw.trim();
  try {
    await apiRequest(`/documents/${id.data}/extraction`, extractionSchema, {
      method: 'PATCH',
      body: { fields: [{ key, value }] },
    });
  } catch (error) {
    if (!(error instanceof ApiError)) console.error('[reviewFieldAction]', error);
    return formStateFromApiError(error);
  }
  refresh();
  return { status: 'success' };
}

/** Student ticks which read values to take over into the linked qualification or test. */
export async function applyExtractionAction(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireRole('student');
  const id = z.uuid().safeParse(fd.get('id'));
  // One checkbox per group carries its keys comma-separated (the grade; a date's year and month).
  const body = applyExtractionRequestSchema.safeParse({
    sourceKeys: fd
      .getAll('sourceKeys')
      .filter((v): v is string => typeof v === 'string')
      .flatMap((v) => v.split(',').filter(Boolean)),
  });
  if (!id.success) return { status: 'error', message: 'Something went wrong. Please reload the page.' };
  if (!body.success) return { status: 'error', message: 'Tick at least one value to copy.' };
  try {
    const res = await apiRequest(`/documents/${id.data}/extraction/apply`, applyExtractionResponseSchema, {
      method: 'POST',
      body: body.data,
    });
    refresh();
    const n = res.applied.length;
    return { status: 'success', message: `${n === 1 ? '1 value' : `${n} values`} copied to your profile.` };
  } catch (error) {
    if (!(error instanceof ApiError)) console.error('[applyExtractionAction]', error);
    return formStateFromApiError(error);
  }
}
