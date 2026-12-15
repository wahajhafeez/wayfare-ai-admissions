'use server';

import { authSessionResponseSchema, signInRequestSchema, signUpRequestSchema } from '@wayfare/shared';
import { redirect } from 'next/navigation';
import { ApiError } from '@/lib/api/api-error';
import { apiRequest } from '@/lib/api/client';
import { clearSessionCookie, setSessionCookie } from '@/lib/auth/session-cookie';
import { fieldErrorsFrom, formStateFromError, type AuthFormState } from './form-state';

const text = (formData: FormData, key: string) => {
  const value = formData.get(key);
  return typeof value === 'string' ? value : '';
};

export async function signUpAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const values = { fullName: text(formData, 'fullName'), email: text(formData, 'email') };
  const parsed = signUpRequestSchema.safeParse({ ...values, password: text(formData, 'password') });
  if (!parsed.success) return { values, fieldErrors: fieldErrorsFrom(parsed.error) };

  try {
    const { session } = await apiRequest('/auth/sign-up', authSessionResponseSchema, {
      method: 'POST',
      body: parsed.data,
      authenticated: false,
    });
    await setSessionCookie(session.token, session.expiresAt);
  } catch (error) {
    if (!(error instanceof ApiError)) console.error('[signUpAction]', error);
    return { values, ...formStateFromError(error) };
  }
  redirect('/dashboard'); // outside try: redirect() works by throwing
}

export async function signInAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const values = { email: text(formData, 'email') };
  const parsed = signInRequestSchema.safeParse({ ...values, password: text(formData, 'password') });
  if (!parsed.success) return { values, fieldErrors: fieldErrorsFrom(parsed.error) };

  let home = '/dashboard';
  try {
    const { session, user } = await apiRequest('/auth/sign-in', authSessionResponseSchema, {
      method: 'POST',
      body: parsed.data,
      authenticated: false,
    });
    await setSessionCookie(session.token, session.expiresAt);
    if (user.role === 'platform_admin') home = '/admin';
  } catch (error) {
    if (!(error instanceof ApiError)) console.error('[signInAction]', error);
    return { values, ...formStateFromError(error) };
  }
  redirect(home);
}

export async function signOutAction(): Promise<void> {
  try {
    await apiRequest('/auth/sign-out', null, { method: 'POST' });
  } catch (error) {
    // Best effort: the cookie is cleared regardless; an unrevoked row still expires on its own.
    if (!(error instanceof ApiError && error.status === 401)) console.error('[signOutAction]', error);
  }
  await clearSessionCookie();
  redirect('/sign-in');
}
