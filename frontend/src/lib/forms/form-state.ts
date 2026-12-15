import type { z } from 'zod';
import { devCause } from '@/features/auth/form-state';
import { ApiError } from '@/lib/api/api-error';

/** Result of a Server Action backing a form. Field keys are dotted paths, e.g. "subscores.writing". */
export interface FormState {
  status: 'idle' | 'success' | 'error';
  message?: string;
  fieldErrors?: Record<string, string>;
}

export const IDLE: FormState = { status: 'idle' };

export function fieldErrorsFromZod(error: z.ZodError): Record<string, string> {
  const result: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join('.') || '_';
    result[key] ??= issue.message;
  }
  return result;
}

/**
 * Validates form input with a shared schema (for field errors), but returns the *input* as the
 * request body. The API parses the body with the same schema, and a schema's transformed output
 * (e.g. `division: null`) is not valid input, so sending `parsed.data` gets rejected.
 */
export function validateForApi(
  schema: z.ZodType,
  input: Record<string, unknown>,
): { ok: true; body: Record<string, unknown> } | { ok: false; fieldErrors: Record<string, string> } {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsFromZod(parsed.error) };
  return { ok: true, body: JSON.parse(JSON.stringify(input)) as Record<string, unknown> };
}

/** Maps an API failure to form state. Validation details from the API map onto fields too. */
export function formStateFromApiError(error: unknown): FormState {
  if (error instanceof ApiError) {
    // Field-level details (validation, or a duplicate like "a source with this link exists").
    if ((error.code === 'VALIDATION_FAILED' || error.code === 'CONFLICT') && Array.isArray(error.details)) {
      const fieldErrors: Record<string, string> = {};
      for (const d of error.details as { path?: unknown[]; message?: string }[]) {
        const key = (d.path ?? []).map(String).join('.') || '_';
        if (d.message) fieldErrors[key] ??= d.message;
      }
      const message = error.code === 'CONFLICT' ? error.message : 'Please check the highlighted fields.';
      return { status: 'error', message, fieldErrors };
    }
    if (error.code === 'LIMIT_REACHED' || error.code === 'NOT_FOUND') {
      return { status: 'error', message: error.message };
    }
  }
  return { status: 'error', message: "We couldn't save that right now. Please try again in a moment." + devCause(error) };
}
