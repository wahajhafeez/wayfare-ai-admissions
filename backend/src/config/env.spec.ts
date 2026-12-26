import { assertNotProduction, devOnlyProviders, parseEnv } from './env.js';

const required = {
  DATABASE_URL: 'postgres://x@localhost/x',
  S3_BUCKET: 'bucket',
};
const base = { ...required, NODE_ENV: 'development' };

describe('parseEnv', () => {
  it('defaults to the fake LLM and no scanner for local development', () => {
    expect(parseEnv(base)).toMatchObject({
      LLM_PROVIDER: 'fake',
      MALWARE_SCANNER: 'none',
    });
  });

  it('has no default NODE_ENV, so a deployment that forgets it does not start in dev mode', () => {
    expect(() => parseEnv(required)).toThrow(/NODE_ENV/);
    expect(() => parseEnv({ ...required, NODE_ENV: 'staging' })).toThrow(
      /NODE_ENV/,
    );
  });

  it('refuses every development-only provider in production', () => {
    const run = () => parseEnv({ ...required, NODE_ENV: 'production' });
    expect(run).toThrow(/PAYMENT_PROVIDER/);
    expect(run).toThrow(/MALWARE_SCANNER/);
    expect(run).toThrow(/LLM_PROVIDER/);
    expect(() =>
      assertNotProduction({ NODE_ENV: 'production', DEMO_MODE: false }, 'X'),
    ).toThrow(/can't run in production/);
    expect(() =>
      assertNotProduction({ NODE_ENV: 'development', DEMO_MODE: false }, 'X'),
    ).not.toThrow();
  });

  it('production needs the gateway secret and refuses an sslmode override in the URL', () => {
    expect(() => parseEnv({ ...required, NODE_ENV: 'production', DEMO_MODE: 'true' })).toThrow(
      /API_GATEWAY_SECRET/,
    );
    expect(() =>
      parseEnv({
        ...base,
        DATABASE_SSL: 'require',
        DATABASE_URL: 'postgres://x@h/x?sslmode=disable',
      }),
    ).toThrow(/sslmode/);
    expect(() =>
      parseEnv({ ...base, DATABASE_SSL: 'disable', DATABASE_URL: 'postgres://x@h/x?sslmode=disable' }),
    ).not.toThrow();
  });

  it('DEMO_MODE=true lets a production deployment run the development-only providers, loudly', () => {
    const production = { ...required, NODE_ENV: 'production', API_GATEWAY_SECRET: 'x'.repeat(40) };
    const env = parseEnv({ ...production, DEMO_MODE: 'true' });
    expect(env.DEMO_MODE).toBe(true);
    expect(devOnlyProviders(env)[0]).toMatch(/DEMO_MODE/);
    expect(devOnlyProviders(env)).toHaveLength(4);
    expect(() => assertNotProduction(env, 'X')).not.toThrow();
    // Anything but the literal "true" keeps the gates.
    expect(() => parseEnv({ ...production, DEMO_MODE: '1' })).toThrow(/DEMO_MODE/);
    expect(() => parseEnv({ ...production, DEMO_MODE: 'false' })).toThrow(/PAYMENT_PROVIDER/);
  });

  it('deployment knobs: in-process worker, gateway secret length, pool sizes, ssl', () => {
    const env = parseEnv({
      ...base,
      WORKER_IN_PROCESS: 'true',
      API_GATEWAY_SECRET: 'x'.repeat(32),
      DATABASE_SSL: 'require',
      DATABASE_POOL_MAX: '4',
      QUEUE_POOL_MAX: '3',
    });
    expect(env).toMatchObject({
      WORKER_IN_PROCESS: true,
      DATABASE_SSL: 'require',
      DATABASE_POOL_MAX: 4,
      QUEUE_POOL_MAX: 3,
    });
    expect(parseEnv(base).WORKER_IN_PROCESS).toBe(false);
    expect(() => parseEnv({ ...base, API_GATEWAY_SECRET: 'short' })).toThrow(/API_GATEWAY_SECRET/);
  });

  it('accepts NODE_ENV=test only under the test runner', () => {
    expect(parseEnv({ ...required, NODE_ENV: 'test' }).NODE_ENV).toBe('test');
    vi.stubEnv('VITEST', '');
    try {
      expect(() => parseEnv({ ...required, NODE_ENV: 'test' })).toThrow(
        /only for the automated tests/,
      );
    } finally {
      vi.unstubAllEnvs();
    }
    expect(devOnlyProviders(parseEnv(base))).toHaveLength(3);
  });

  it('requires a key for Gemini', () => {
    expect(() => parseEnv({ ...base, LLM_PROVIDER: 'gemini' })).toThrow(
      /LLM_API_KEY/,
    );
    expect(
      parseEnv({ ...base, LLM_PROVIDER: 'gemini', LLM_API_KEY: 'k' }).LLM_MODEL,
    ).toBe('gemini-3.5-flash');
  });

  it('refuses to run in production without a malware scanner or with the fake LLM (D9)', () => {
    expect(() =>
      parseEnv({
        ...base,
        NODE_ENV: 'production',
        LLM_PROVIDER: 'gemini',
        LLM_API_KEY: 'k',
      }),
    ).toThrow(/MALWARE_SCANNER/);
    expect(() => parseEnv({ ...base, NODE_ENV: 'production' })).toThrow(
      /fake is for development only/,
    );
  });
});
