// One-command local setup. Safe to re-run: never overwrites your .env files.
// Usage (from anywhere inside the repo): pnpm run setup
import { execSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkDocker } from './docker-check.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const at = (...p) => resolve(root, ...p);
const step = (n, msg) => console.log(`\n[${n}/5] ${msg}`);
const stop = (msg) => {
  console.error(`\n✗ ${msg}\n  Then run  pnpm run setup  again. For a full check run  pnpm run doctor\n`);
  process.exit(1);
};
const run = (cmd) => {
  try {
    execSync(cmd, { cwd: root, stdio: 'inherit' });
  } catch {
    stop(`"${cmd}" failed — the error is printed above.`);
  }
};

step(1, 'Environment files');
for (const [example, target] of [
  ['backend/.env.example', 'backend/.env'],
  ['frontend/.env.example', 'frontend/.env.local'],
]) {
  if (existsSync(at(target))) console.log(`  ✓ ${target} already exists (kept as is)`);
  else {
    copyFileSync(at(example), at(target));
    console.log(`  ✓ created ${target} from ${example}`);
  }
}

step(2, 'Docker');
const docker = checkDocker();
if (!docker.ok) stop(`${docker.problem}\n  → ${docker.fix}`);
console.log(`  ✓ Docker engine ${docker.version} is running`);

step(3, 'Starting Postgres + MinIO (pnpm run db:up)');
if (!existsSync(at('node_modules'))) stop('Dependencies are not installed. Run:  pnpm install --frozen-lockfile');
run('pnpm run db:up');
const url = Object.fromEntries(
  readFileSync(at('backend/.env'), 'utf8')
    .split('\n')
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
).DATABASE_URL;
const pg = createRequire(at('backend/package.json'))('pg');
let ready = false;
let lastError = '';
for (let i = 0; i < 30 && !ready; i++) {
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 2000 });
  try {
    await client.connect();
    ready = true;
  } catch (e) {
    lastError = e.message;
    await new Promise((r) => setTimeout(r, 2000));
  } finally {
    await client.end().catch(() => {});
  }
}
if (!ready) stop(`Postgres did not accept connections within 60s: ${lastError}`);
console.log('  ✓ Postgres is accepting connections');

step(4, 'Building shared contracts');
run('pnpm run build:shared');

step(5, 'Applying database migrations');
run('pnpm run db:migrate');

console.log(`
✓ Setup complete. Start the apps in three terminal tabs (all from the repo root):

    pnpm run dev:api
    pnpm run dev:worker
    pnpm run dev:web

Then open http://localhost:3000
`);
