import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const store = { get: vi.fn(), set: vi.fn(), delete: vi.fn() };

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ cookies: async () => store }));

// The cookie name and flags are fixed when the module loads, so each test loads it fresh.
async function load(nodeEnv: 'production' | 'development') {
  vi.stubEnv('NODE_ENV', nodeEnv);
  vi.resetModules();
  return import('./session-cookie');
}

describe('session cookie', () => {
  beforeEach(() => {
    store.get.mockReset();
    store.set.mockReset();
    store.delete.mockReset();
  });
  afterEach(() => vi.unstubAllEnvs());

  it('sets an httpOnly, Secure, SameSite=Lax __Host- cookie in production', async () => {
    const { setSessionCookie } = await load('production');
    await setSessionCookie('made-up-token', '2027-01-01T00:00:00.000Z');

    expect(store.set).toHaveBeenCalledWith('__Host-wf_session', 'made-up-token', {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
      expires: new Date('2027-01-01T00:00:00.000Z'),
    });
  });

  it('clears the production cookie with Secure and Path=/ so the browser accepts it', async () => {
    const { clearSessionCookie } = await load('production');
    await clearSessionCookie();

    // A bare delete(name) sends no Secure attribute, which browsers reject for a __Host- cookie.
    expect(store.delete).not.toHaveBeenCalled();
    expect(store.set).toHaveBeenCalledWith('__Host-wf_session', '', {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    });
  });

  it('uses the plain cookie name without Secure in development', async () => {
    const { clearSessionCookie, getSessionToken } = await load('development');
    store.get.mockReturnValue({ value: 'made-up-token' });

    expect(await getSessionToken()).toBe('made-up-token');
    expect(store.get).toHaveBeenCalledWith('wf_session');

    await clearSessionCookie();
    expect(store.set).toHaveBeenCalledWith('wf_session', '', expect.objectContaining({ secure: false, maxAge: 0 }));
  });
});
