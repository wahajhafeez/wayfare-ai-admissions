// Creates the private documents bucket in local object storage (MinIO in docker-compose).
// Runs as part of `pnpm run db:up`. Safe to re-run. Refuses to touch anything but a local endpoint.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const at = (...p) => resolve(root, ...p);

const env = Object.fromEntries(
  readFileSync(at('backend/.env'), 'utf8')
    .split('\n')
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
);
const { S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY } = env;

const isLocal = (url) => {
  try {
    return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
  } catch {
    return false;
  }
};
if (!S3_ENDPOINT || !isLocal(S3_ENDPOINT)) {
  console.log('  • S3_ENDPOINT is not a local address — skipping bucket creation (production buckets are provisioned separately).');
  process.exit(0);
}
if (!S3_BUCKET) {
  console.error('  ✗ S3_BUCKET is missing from backend/.env');
  process.exit(1);
}

const { S3Client, HeadBucketCommand, CreateBucketCommand } = createRequire(at('backend/package.json'))(
  '@aws-sdk/client-s3',
);
const s3 = new S3Client({
  endpoint: S3_ENDPOINT,
  region: S3_REGION || 'eu-central-1',
  forcePathStyle: true,
  credentials: { accessKeyId: S3_ACCESS_KEY_ID ?? '', secretAccessKey: S3_SECRET_ACCESS_KEY ?? '' },
});

let lastError = '';
for (let attempt = 0; attempt < 30; attempt++) {
  try {
    await s3.send(new HeadBucketCommand({ Bucket: S3_BUCKET }));
    console.log(`  ✓ Bucket "${S3_BUCKET}" exists`);
    process.exit(0);
  } catch (error) {
    const status = error?.$metadata?.httpStatusCode;
    if (status === 404) {
      // New buckets are private by default: no anonymous access.
      await s3.send(new CreateBucketCommand({ Bucket: S3_BUCKET }));
      console.log(`  ✓ Created private bucket "${S3_BUCKET}"`);
      process.exit(0);
    }
    if (status === 403) {
      console.error(`  ✗ Storage refused the credentials in backend/.env (S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY).`);
      process.exit(1);
    }
    lastError = error?.code ?? error?.name ?? String(error); // storage still starting
    await new Promise((r) => setTimeout(r, 2000));
  }
}
console.error(`  ✗ Object storage at ${S3_ENDPOINT} did not answer within 60s (${lastError}). Is the "minio" container running?`);
process.exit(1);
