import 'server-only';
import { cookies } from 'next/headers';

const IS_PRODUCTION = process.env.NODE_ENV === 'production';

// __Host- prefix in production: Secure, path=/, no Domain — can't be set by a subdomain.
const SESSION_COOKIE = IS_PRODUCTION ? '__Host-wf_session' : 'wf_session';

// Used for both setting and clearing. A browser ignores any Set-Cookie for a __Host- name that lacks
// Secure and Path=/, so clearing has to send the same attributes (a bare cookies().delete(name) does not).
const COOKIE_ATTRIBUTES = {
  httpOnly: true,
  secure: IS_PRODUCTION,
  sameSite: 'lax',
  path: '/',
} as const;

export async function getSessionToken(): Promise<string | null> {
  return (await cookies()).get(SESSION_COOKIE)?.value ?? null;
}

/** Only callable from Server Actions / Route Handlers. The token never reaches client JS. */
export async function setSessionCookie(token: string, expiresAt: string): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, token, { ...COOKIE_ATTRIBUTES, expires: new Date(expiresAt) });
}

export async function clearSessionCookie(): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, '', { ...COOKIE_ATTRIBUTES, maxAge: 0 });
}
