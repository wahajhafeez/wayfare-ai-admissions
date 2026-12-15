// Checks the LLM settings in backend/.env with one tiny request (no student data is sent).
// Usage (from the repo root): pnpm run llm:check
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const envFile = resolve(dirname(fileURLToPath(import.meta.url)), '..', '.env');
const fail = (msg) => {
  console.error(`\n✗ ${msg}\n`);
  process.exit(1);
};
if (!existsSync(envFile))
  fail('backend/.env is missing. Run  pnpm run setup  first.');
process.loadEnvFile(envFile);

const provider = process.env.LLM_PROVIDER ?? 'fake';
const model = process.env.LLM_MODEL ?? 'gemini-3.5-flash';
const key = (process.env.LLM_API_KEY ?? '').trim();

if (provider === 'fake') {
  console.log(
    '• LLM_PROVIDER=fake — documents get placeholder readings. Set LLM_PROVIDER=gemini to use Gemini.',
  );
  process.exit(0);
}
if (provider !== 'gemini')
  fail(`Unknown LLM_PROVIDER "${provider}" (use gemini or fake).`);
if (!key)
  fail(
    'LLM_API_KEY is empty in backend/.env. Create a key at https://aistudio.google.com → Get API key.',
  );

const { GoogleGenAI, ApiError } = await import('@google/genai');
const ai = new GoogleGenAI({
  apiKey: key,
  httpOptions: { timeout: 30_000, retryOptions: { attempts: 1 } },
});
// Google's own error text never contains the key, but strip it anyway in case that changes.
const clean = (text) =>
  String(text ?? '')
    .split(key)
    .join('***')
    .replace(/\s+/g, ' ')
    .slice(0, 300);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BUSY = new Set([500, 502, 503, 504]);
const WAITS_MS = [5_000, 15_000, 30_000];

console.log(
  `Checking ${model} with your key (${key.length} characters, never printed)…`,
);
for (let attempt = 0; ; attempt++) {
  const started = Date.now();
  try {
    const res = await ai.models.generateContent({
      model,
      contents: 'Reply with {"ok": true}.',
      config: {
        responseMimeType: 'application/json',
        responseJsonSchema: {
          type: 'object',
          properties: { ok: { type: 'boolean' } },
          required: ['ok'],
        },
        temperature: 0,
      },
    });
    const parsed = JSON.parse(res.text ?? '{}');
    if (parsed.ok !== true)
      fail(
        `The model answered, but not as expected: ${res.text?.slice(0, 200)}`,
      );
    console.log(
      `✓ Gemini works: ${model} answered in ${Date.now() - started} ms (${res.usageMetadata?.totalTokenCount ?? '?'} tokens).`,
    );
    console.log(
      '  Your key is valid. Free tier: Google may use what you send to improve its products — only SAMPLE documents.',
    );
    process.exit(0);
  } catch (error) {
    if (!(error instanceof ApiError)) {
      fail(
        `Could not reach Gemini: ${error?.name ?? 'error'} — check your internet connection.`,
      );
    }
    const detail = clean(error.message);
    if (BUSY.has(error.status) && attempt < WAITS_MS.length) {
      console.log(
        `  … ${error.status} (Google is busy). Trying again in ${WAITS_MS[attempt] / 1000}s.`,
      );
      await sleep(WAITS_MS[attempt]);
      continue;
    }
    const hints = {
      400: 'The request or key format was rejected. Copy the key again from AI Studio.',
      401: 'The key was rejected. Create a new key in AI Studio and paste it into backend/.env.',
      403: 'The key has no access to this model or the Gemini API. Check the key’s project in AI Studio.',
      404: `Model "${model}" was not found. Check the exact model name in AI Studio and set LLM_MODEL.`,
      429: 'Rate limit or daily quota reached. Wait (daily quota resets at midnight Pacific time) or check limits in AI Studio.',
    };
    const busyHint =
      'Google says the model is overloaded. Your key was accepted (a bad key gives 400/401/403). ' +
      'Try again in a few minutes, or test another model without editing .env:\n' +
      '    LLM_MODEL=gemini-3.5-flash-lite pnpm run llm:check';
    fail(
      `Gemini responded ${error.status}. ${BUSY.has(error.status) ? busyHint : (hints[error.status] ?? 'See AI Studio for details.')}\n` +
        `  Google said: ${detail}`,
    );
  }
}
