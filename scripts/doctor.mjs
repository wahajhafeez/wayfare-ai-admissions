// Checks everything Wayfare needs to run locally and says what to fix.
// Usage (from the repo root): pnpm run doctor
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { connect } from 'node:net';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkDocker } from './docker-check.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const at = (...p) => resolve(root, ...p);
const WINDOWS = process.platform === 'win32';
let problems = 0;
const ok = (msg) => console.log(`  ✓ ${msg}`);
const bad = (msg, fix) => {
  problems += 1;
  console.log(`  ✗ ${msg}${fix ? `\n      → ${fix}` : ''}`);
};
const warn = (msg, fix) => console.log(`  ! ${msg}${fix ? `\n      → ${fix}` : ''}`);
const sh = (cmd) => {
  try {
    return { ok: true, out: execSync(cmd, { stdio: ['ignore', 'pipe', 'pipe'], timeout: 15000 }).toString().trim() };
  } catch (e) {
    return { ok: false, out: `${e.stdout ?? ''}${e.stderr ?? ''}`.trim() };
  }
};
const readEnv = (file) =>
  existsSync(file)
    ? Object.fromEntries(
        readFileSync(file, 'utf8')
          .split('\n')
          .map((l) => l.trim())
          .filter((l) => l && !l.startsWith('#') && l.includes('='))
          .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
      )
    : null;
const portOpen = (port, host = '127.0.0.1') =>
  new Promise((done) => {
    const s = connect({ port, host, timeout: 1500 });
    s.once('connect', () => (s.destroy(), done(true)));
    s.once('error', () => done(false));
    s.once('timeout', () => (s.destroy(), done(false)));
  });

console.log('\nWayfare doctor\n');

console.log('Tools');
const major = Number(process.versions.node.split('.')[0]);
major >= 22 ? ok(`Node ${process.versions.node}`) : bad(`Node ${process.versions.node} (need 22+)`, 'Install Node 22 LTS or newer (see .nvmrc)');
const pnpmV = sh('pnpm -v');
if (pnpmV.ok && Number(pnpmV.out.split('.')[0]) >= 12) ok(`pnpm ${pnpmV.out}`);
else bad(`pnpm ${pnpmV.ok ? pnpmV.out : 'not found'} (need 12)`, 'Run:  corepack enable pnpm   (the version is pinned in package.json)');
for (const lock of ['package-lock.json', 'npm-shrinkwrap.json', 'yarn.lock']) {
  if (existsSync(at(lock))) bad(`${lock} found — this repo is pnpm-only`, `Delete ${lock} and run:  pnpm install --frozen-lockfile`);
}

console.log('\nProject');
existsSync(at('node_modules')) ? ok('Dependencies installed') : bad('node_modules missing', 'Run from the repo root:  pnpm install --frozen-lockfile');
const backendEnv = readEnv(at('backend/.env'));
backendEnv ? ok('backend/.env exists') : bad('backend/.env missing', 'Run:  cp backend/.env.example backend/.env');
const webEnv = readEnv(at('frontend/.env.local'));
if (!webEnv) bad('frontend/.env.local missing', 'Run:  cp frontend/.env.example frontend/.env.local  (then restart pnpm run dev:web)');
else webEnv.API_URL ? ok(`frontend/.env.local → API_URL=${webEnv.API_URL}`) : bad('frontend/.env.local has no API_URL', 'Copy it again from frontend/.env.example');
existsSync(at('shared/dist/index.js')) ? ok('Shared contracts built') : bad('shared/ not built', 'Run:  pnpm run build:shared');

console.log('\nDocker');
const docker = checkDocker();
if (!docker.ok) {
  bad(docker.problem, docker.fix);
} else {
  ok(`Docker engine ${docker.version} is running`);
  const ps = sh(`docker compose -f "${at('docker-compose.yml')}" ps --services --filter status=running`);
  const running = ps.ok ? ps.out.split('\n').filter(Boolean) : [];
  for (const svc of ['postgres', 'minio']) {
    running.includes(svc) ? ok(`Container "${svc}" is running`) : bad(`Container "${svc}" is not running`, 'Run:  pnpm run db:up   (if it fails, paste its output)');
  }
}

console.log('\nDatabase');
if (backendEnv?.DATABASE_URL) {
  const url = new URL(backendEnv.DATABASE_URL);
  const port = Number(url.port || 5432);
  if (!(await portOpen(port, url.hostname === 'localhost' ? '127.0.0.1' : url.hostname))) {
    bad(`Nothing is listening on ${url.hostname}:${port}`, 'Start the database:  pnpm run db:up');
  } else {
    // lsof only exists on macOS/Linux; on Windows the connection test below is the check.
    const listeners = WINDOWS ? '' : sh(`lsof -nP -iTCP:${port} -sTCP:LISTEN`).out;
    const owner = listeners.split('\n').slice(1).map((l) => l.split(/\s+/)[0]);
    if (owner.length && !owner.some((p) => /docker|com\.docke|vpnkit|orbstack|ssh/i.test(p))) {
      warn(
        `Port ${port} is held by: ${[...new Set(owner)].join(', ')} (not Docker)`,
        'A local Postgres may be answering instead of the Docker one. Stop that service and try again.',
      );
    }
    try {
      const pg = createRequire(at('backend/package.json'))('pg');
      const client = new pg.Client({ connectionString: backendEnv.DATABASE_URL, connectionTimeoutMillis: 4000 });
      await client.connect();
      ok(`Connected to ${url.hostname}:${port}/${url.pathname.slice(1)} as ${url.username}`);
      const journal = JSON.parse(readFileSync(at('backend/src/database/migrations/meta/_journal.json'), 'utf8')).entries.length;
      const applied = await client
        .query('select count(*)::int as n from drizzle.__drizzle_migrations')
        .then((r) => r.rows[0].n)
        .catch(() => 0);
      applied >= journal ? ok(`Migrations applied (${applied}/${journal})`) : bad(`Migrations applied: ${applied}/${journal}`, 'Run:  pnpm run db:migrate');
      await client.end();
    } catch (e) {
      const otherPostgres = e.code === '28P01' || e.code === '3D000';
      bad(
        `Postgres refused the connection: ${e.message}`,
        otherPostgres
          ? 'A different Postgres is probably on this port. Stop that service and run:  pnpm run db:up'
          : 'Run:  pnpm run db:up',
      );
    }
  }
} else {
  bad('No DATABASE_URL to check', 'Create backend/.env first');
}

console.log('\nStorage');
(await portOpen(9000)) ? ok('MinIO answering on :9000') : bad('Nothing on :9000 (document uploads will fail)', 'Run:  pnpm run db:up');

console.log('\nAI reading (T4)');
{
  const provider = backendEnv?.LLM_PROVIDER?.trim() || 'fake';
  const keySet = Boolean(backendEnv?.LLM_API_KEY?.trim());
  if (provider === 'fake') warn('LLM_PROVIDER=fake — documents get placeholder readings', 'For Gemini set LLM_PROVIDER=gemini and LLM_API_KEY in backend/.env, then run:  pnpm run llm:check');
  else if (provider === 'gemini' && !keySet) bad('LLM_PROVIDER=gemini but LLM_API_KEY is empty', 'Create a key at https://aistudio.google.com and put it in backend/.env (never in chat or git)');
  else if (provider === 'gemini') ok(`Gemini configured (${backendEnv?.LLM_MODEL?.trim() || 'gemini-3.5-flash'}) — verify the key with:  pnpm run llm:check`);
  else bad(`Unknown LLM_PROVIDER "${provider}"`, 'Use gemini or fake in backend/.env');
}

console.log('\nApps (only if you have started them)');
const health = await fetch('http://localhost:4000/api/v1/health').then((r) => r.ok).catch(() => false);
health ? ok('API is running on :4000') : warn('API not running on :4000', 'Start it in its own tab:  pnpm run dev:api');
(await portOpen(3000)) ? ok('Web app is running on :3000') : warn('Web app not running on :3000', 'Start it in its own tab:  pnpm run dev:web');
if (WINDOWS) warn('Worker: not checked on Windows', 'Make sure  pnpm run dev:worker  is running in its own tab');
else if (sh('pgrep -f "dist-worker/worker|dist/worker"').ok) ok('Worker is running (background jobs)');
else warn('Worker not running — documents stay "Being read"', 'Start it in its own tab:  pnpm run dev:worker');

console.log(problems ? `\n${problems} problem(s) found — fix them top to bottom, then run  pnpm run doctor  again.\n` : '\nAll good. Open http://localhost:3000\n');
process.exit(problems ? 1 : 0);
