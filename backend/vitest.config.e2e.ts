import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // Every e2e file boots its own PGlite (WASM Postgres) and applies all migrations. With one worker per
    // CPU core the workers run out of memory on a 16 GB laptop ("Fatal process out of memory: Zone"),
    // and the slow start then trips the default 10 s hook timeout.
    maxWorkers: 2,
    hookTimeout: 60_000,
  },
});
