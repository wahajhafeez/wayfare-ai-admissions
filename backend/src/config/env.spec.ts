import { parseEnv } from './env.js';

const base = { DATABASE_URL: 'postgres://x@localhost/x', S3_BUCKET: 'bucket' };

describe('parseEnv', () => {
  it('defaults to the fake LLM and no scanner for local development', () => {
    expect(parseEnv(base)).toMatchObject({
      LLM_PROVIDER: 'fake',
      MALWARE_SCANNER: 'none',
    });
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
