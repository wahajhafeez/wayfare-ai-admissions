'use server';

import { requireRole } from '@/lib/auth/current-user';
import { attestationRuleInputSchema, attestationStepInputSchema } from '@wayfare/shared';
import { refresh } from 'next/cache';
import { z } from 'zod';
import { ApiError } from '@/lib/api/api-error';
import { apiRequest } from '@/lib/api/client';
import { formStateFromApiError, validateForApi, type FormState } from '@/lib/forms/form-state';
import { attestationRuleFromForm, attestationStepFromForm } from './form-data';

// The API re-checks platform_admin on every call; these only shape input and refresh the page.

async function send(schema: z.ZodType, input: unknown, path: string, method: 'POST' | 'PUT'): Promise<FormState> {
  const checked = validateForApi(schema, input as Record<string, unknown>);
  if (!checked.ok) return { status: 'error', message: 'Please check the highlighted fields.', fieldErrors: flatten(checked.fieldErrors) };
  try {
    await apiRequest(path, null, { method, body: checked.body });
  } catch (error) {
    if (!(error instanceof ApiError)) console.error('[attestation action]', error);
    const state = formStateFromApiError(error);
    return state.fieldErrors ? { ...state, fieldErrors: flatten(state.fieldErrors) } : state;
  }
  refresh();
  return { status: 'success' };
}

/** "conditions.portalTypes.0" → "portalTypes", so errors land on the form's inputs. */
const flatten = (errors: Record<string, string>): Record<string, string> =>
  Object.fromEntries(Object.entries(errors).map(([k, v]) => [k.replace(/^conditions\./, '').split('.')[0] ?? k, v]));

const idPath = (base: string, id: string | null) => {
  const ok = id === null ? null : z.uuid().safeParse(id).data;
  return id === null ? { path: base, method: 'POST' as const } : { path: `${base}/${ok ?? 'invalid'}`, method: 'PUT' as const };
};

export async function saveAttestationStepAction(id: string | null, _prev: FormState, fd: FormData): Promise<FormState> {
  await requireRole('platform_admin'); // never rely on the page or the API alone (defence in depth)
  const { path, method } = idPath('/admin/attestation-steps', id);
  return send(attestationStepInputSchema, attestationStepFromForm(fd), path, method);
}

export async function saveAttestationRuleAction(id: string | null, _prev: FormState, fd: FormData): Promise<FormState> {
  await requireRole('platform_admin'); // never rely on the page or the API alone (defence in depth)
  const { path, method } = idPath('/admin/attestation-rules', id);
  return send(attestationRuleInputSchema, attestationRuleFromForm(fd), path, method);
}
