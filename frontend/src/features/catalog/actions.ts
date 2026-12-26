'use server';

import { requireRole } from '@/lib/auth/current-user';
import {
  conflictInputSchema,
  deadlineInputSchema,
  languageRequirementInputSchema,
  portalInputSchema,
  programDetailSchema,
  programInputSchema,
  programUpdateSchema,
  reactivateProgramInputSchema,
  requirementInputSchema,
  resolveConflictInputSchema,
  sourceInputSchema,
  universityInputSchema,
  verifySourceInputSchema,
} from '@wayfare/shared';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { ApiError } from '@/lib/api/api-error';
import { apiRequest } from '@/lib/api/client';
import { formStateFromApiError, validateForApi, type FormState } from '@/lib/forms/form-state';
import {
  conflictFromForm,
  deadlineFromForm,
  languageRequirementFromForm,
  portalFromForm,
  programFromForm,
  requirementFromForm,
  resolveFromForm,
  sourceFromForm,
  universityFromForm,
  verifyFromForm,
} from './form-data';

// Admin catalog mutations. The API re-checks the platform_admin role on every call; these actions
// only shape and pre-validate input (for inline errors) and refresh the page afterwards.

const uuid = (v: unknown) => z.uuid().safeParse(v).data;

async function send(
  schema: z.ZodType,
  input: Record<string, unknown>,
  path: string,
  method: 'POST' | 'PUT',
): Promise<FormState> {
  const checked = validateForApi(schema, input);
  if (!checked.ok) {
    return { status: 'error', message: 'Please check the highlighted fields.', fieldErrors: ruleFieldNames(checked.fieldErrors) };
  }
  try {
    await apiRequest(path, null, { method, body: checked.body });
  } catch (error) {
    if (!(error instanceof ApiError)) console.error('[catalog action]', error);
    const state = formStateFromApiError(error);
    return state.fieldErrors ? { ...state, fieldErrors: ruleFieldNames(state.fieldErrors) } : state;
  }
  refresh();
  return { status: 'success' };
}

/** "rule.minValue" (API path) → "ruleMinValue" (form field name), so rule errors land on their inputs. */
function ruleFieldNames(errors: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(errors).map(([k, v]) => [
      k.startsWith('rule.') ? `rule${k.charAt(5).toUpperCase()}${k.slice(6).split('.')[0]}` : k,
      v,
    ]),
  );
}

const missing: FormState = { status: 'error', message: 'That item no longer exists.' };

export async function saveSourceAction(id: string | null, _prev: FormState, fd: FormData): Promise<FormState> {
  await requireRole('platform_admin'); // never rely on the page or the API alone (defence in depth)
  const input = sourceFromForm(fd);
  return id ? send(sourceInputSchema, input, `/admin/sources/${uuid(id) ?? ''}`, 'PUT') : send(sourceInputSchema, input, '/admin/sources', 'POST');
}

export async function savePortalAction(id: string | null, _prev: FormState, fd: FormData): Promise<FormState> {
  await requireRole('platform_admin'); // never rely on the page or the API alone (defence in depth)
  const input = portalFromForm(fd);
  return id
    ? send(portalInputSchema, input, `/admin/application-portals/${uuid(id) ?? ''}`, 'PUT')
    : send(portalInputSchema, input, '/admin/application-portals', 'POST');
}

export async function saveUniversityAction(id: string | null, _prev: FormState, fd: FormData): Promise<FormState> {
  await requireRole('platform_admin'); // never rely on the page or the API alone (defence in depth)
  const input = universityFromForm(fd);
  return id
    ? send(universityInputSchema, input, `/admin/universities/${uuid(id) ?? ''}`, 'PUT')
    : send(universityInputSchema, input, '/admin/universities', 'POST');
}

/** Creates a program and opens it, so its requirements and deadlines can be added next. */
export async function createProgramAction(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireRole('platform_admin'); // never rely on the page or the API alone (defence in depth)
  const checked = validateForApi(programInputSchema, programFromForm(fd));
  if (!checked.ok) return { status: 'error', message: 'Please check the highlighted fields.', fieldErrors: checked.fieldErrors };
  let id: string;
  try {
    id = (await apiRequest('/admin/programs', programDetailSchema, { method: 'POST', body: checked.body })).id;
  } catch (error) {
    if (!(error instanceof ApiError)) console.error('[catalog action]', error);
    return formStateFromApiError(error);
  }
  redirect(`/admin/programs/${id}`);
}

export async function updateProgramAction(id: string, _prev: FormState, fd: FormData): Promise<FormState> {
  await requireRole('platform_admin'); // never rely on the page or the API alone (defence in depth)
  const programId = uuid(id);
  if (!programId) return missing;
  return send(programUpdateSchema, programFromForm(fd), `/admin/programs/${programId}`, 'PUT');
}

const FACTS = {
  requirements: { schema: requirementInputSchema, fromForm: requirementFromForm },
  'language-requirements': { schema: languageRequirementInputSchema, fromForm: languageRequirementFromForm },
  deadlines: { schema: deadlineInputSchema, fromForm: deadlineFromForm },
} as const;
export type FactPath = keyof typeof FACTS;

export async function saveFactAction(
  kind: FactPath,
  programId: string,
  factId: string | null,
  _prev: FormState,
  fd: FormData,
): Promise<FormState> {
  await requireRole('platform_admin'); // never rely on the page or the API alone (defence in depth)
  const fact = FACTS[kind];
  const pid = uuid(programId);
  if (!fact || !pid) return missing;
  const base = `/admin/programs/${pid}/${kind}`;
  if (!factId) return send(fact.schema, fact.fromForm(fd), base, 'POST');
  const fid = uuid(factId);
  return fid ? send(fact.schema, fact.fromForm(fd), `${base}/${fid}`, 'PUT') : missing;
}

/** Retires (never deletes) a requirement, language requirement or deadline. */
export async function retireFactAction(kind: FactPath, programId: string, factId: string): Promise<FormState> {
  await requireRole('platform_admin'); // never rely on the page or the API alone (defence in depth)
  const pid = uuid(programId);
  const fid = uuid(factId);
  if (!FACTS[kind] || !pid || !fid) return missing;
  try {
    await apiRequest(`/admin/programs/${pid}/${kind}/${fid}`, null, { method: 'DELETE' });
  } catch (error) {
    if (!(error instanceof ApiError)) console.error('[catalog action]', error);
    return formStateFromApiError(error);
  }
  refresh();
  return { status: 'success' };
}

// ─── Verification (T6) ──────────────────────────────────────────────────────────

/** An admin re-checked the page by hand. */
export async function verifySourceAction(id: string, _prev: FormState, fd: FormData): Promise<FormState> {
  await requireRole('platform_admin'); // never rely on the page or the API alone (defence in depth)
  const sourceId = uuid(id);
  if (!sourceId) return missing;
  return send(verifySourceInputSchema, verifyFromForm(fd), `/admin/sources/${sourceId}/verify`, 'POST');
}

/** The admin re-checked every fact of a flagged program: back to active, note in the log. */
export async function reactivateProgramAction(id: string, _prev: FormState, fd: FormData): Promise<FormState> {
  await requireRole('platform_admin'); // never rely on the page or the API alone (defence in depth)
  const programId = uuid(id);
  if (!programId) return missing;
  return send(reactivateProgramInputSchema, { note: String(fd.get('note') ?? '') }, `/admin/programs/${programId}/reactivate`, 'POST');
}

/** Flags two sources disagreeing about a fact. The fact itself is not changed. */
export async function flagConflictAction(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireRole('platform_admin'); // never rely on the page or the API alone (defence in depth)
  return send(conflictInputSchema, conflictFromForm(fd), '/admin/conflicts', 'POST');
}

export async function resolveConflictAction(id: string, _prev: FormState, fd: FormData): Promise<FormState> {
  await requireRole('platform_admin'); // never rely on the page or the API alone (defence in depth)
  const conflictId = uuid(id);
  if (!conflictId) return missing;
  return send(resolveConflictInputSchema, resolveFromForm(fd), `/admin/conflicts/${conflictId}/resolve`, 'POST');
}
