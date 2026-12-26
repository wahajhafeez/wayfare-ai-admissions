// Applies Drizzle migrations and, unlike `drizzle-kit migrate`, says exactly why it failed.
// Usage (from the repo root): pnpm run db:migrate
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

const backendDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const envFile = resolve(backendDir, '.env');
const fail = (msg) => {
  console.error(`\n✗ ${msg}\n`);
  process.exit(1);
};

// Locally the URL comes from backend/.env; on a host it is already in the environment.
if (existsSync(envFile)) process.loadEnvFile(envFile);
const url = process.env.DATABASE_URL;
if (!url) fail('DATABASE_URL is not set (backend/.env locally — cp backend/.env.example backend/.env — or the host environment)');

const safeUrl = url.replace(/\/\/([^:/@]+):[^@]*@/, '//$1:***@');
const pool = new pg.Pool({
  connectionString: url,
  connectionTimeoutMillis: 5000,
  max: 1,
  ...(process.env.DATABASE_SSL === 'require' ? { ssl: { rejectUnauthorized: false } } : {}),
});

try {
  await pool.query('select 1');
} catch (error) {
  await pool.end().catch(() => {});
  const code = error?.code ?? error?.errors?.[0]?.code;
  const reasons = {
    ECONNREFUSED:
      'Nothing is accepting connections there. Open Docker Desktop, wait until it says it is running, then run:  pnpm run db:up',
    ETIMEDOUT: 'Connection timed out. Is Docker Desktop running? Then run:  pnpm run db:up',
    ENOTFOUND: 'The database host in DATABASE_URL does not exist. Check backend/.env.',
    '28P01':
      'Postgres rejected the wayfare user/password. Another Postgres (a locally installed one) is probably ' +
      'answering on that port. Stop it and run:  pnpm run db:up',
    '3D000':
      'The "wayfare" database does not exist on the server at that port — probably a different Postgres, not the Docker one. Stop it and run:  pnpm run db:up',
    '28000': 'Postgres refused the role. Probably a different Postgres on port 5432; stop it and run:  pnpm run db:up',
  };
  fail(`Can't connect to Postgres at ${safeUrl}\n  ${error?.message ?? error}\n  → ${reasons[code] ?? 'See the message above.'}`);
}

// One runner at a time: a deploy overlap (old instance still up, new one starting) or a manual run next
// to the start command must not apply the same files twice. Drizzle's migrator takes no lock of its
// own. Session-level advisory lock on one dedicated client (works through a session pooler).
const MIGRATION_LOCK = 7_240_119_001;
const client = await pool.connect();
try {
  await client.query('select pg_advisory_lock($1)', [MIGRATION_LOCK]);
  try {
    await migrate(drizzle(client), { migrationsFolder: resolve(backendDir, 'src/database/migrations') });
  } finally {
    await client.query('select pg_advisory_unlock($1)', [MIGRATION_LOCK]).catch(() => {});
  }
  const { rows } = await client.query('select count(*)::int as n from drizzle.__drizzle_migrations');
  console.log(`✓ Database is up to date (${rows[0].n} migrations applied) — ${safeUrl}`);
} catch (error) {
  fail(`Migration failed: ${error?.message ?? error}${error?.cause ? `\n  cause: ${error.cause.message ?? error.cause}` : ''}`);
} finally {
  client.release();
  await pool.end().catch(() => {});
}
