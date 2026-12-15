import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite-pgvector';
import type { Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { ENV, parseEnv } from '../../src/config/env.js';
import { DB, type Database } from '../../src/database/database.module.js';
import * as schema from '../../src/database/schema/index.js';
import { LLM_CLIENT } from '../../src/ai/llm-client.js';
import { FakeLlmClient } from '../../src/ai/providers/fake-llm-client.js';
import { JOB_QUEUE } from '../../src/jobs/job-queue.js';
import { OBJECT_STORAGE } from '../../src/storage/object-storage.js';
import { PAGE_FETCHER } from '../../src/modules/verification/page-fetcher.js';
import { FakeJobQueue } from './fake-job-queue.js';
import { FakePageFetcher } from './fake-page-fetcher.js';
import { FakeObjectStorage } from './fake-storage.js';

export interface TestApp {
  app: NestExpressApplication;
  db: Database;
  storage: FakeObjectStorage;
  queue: FakeJobQueue;
  llm: FakeLlmClient;
  pages: FakePageFetcher;
  close: () => Promise<void>;
}

/**
 * Boots the real AppModule against an in-process Postgres 17 (PGlite + pgvector) with the real
 * migrations applied. No Docker needed; each call gets an isolated, empty database.
 */
export async function createTestApp(
  options: { env?: Record<string, string>; controllers?: Type[] } = {},
): Promise<TestApp> {
  const client = new PGlite({ extensions: { vector } });
  const pgliteDb = drizzle(client, { schema });
  await migrate(pgliteDb, {
    migrationsFolder: resolve(
      import.meta.dirname,
      '../../src/database/migrations',
    ),
  });
  // Same query-builder API as node-postgres; only the driver differs.
  const db = pgliteDb as unknown as Database;

  const env = parseEnv({
    NODE_ENV: 'test',
    DATABASE_URL: 'postgres://unused-in-tests',
    AUTH_RATE_LIMIT_PER_MINUTE: '1000',
    S3_BUCKET: 'wayfare-test',
    ...options.env,
  });

  const storage = new FakeObjectStorage();
  const queue = new FakeJobQueue();
  const llm = new FakeLlmClient();
  const pages = new FakePageFetcher();
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
    controllers: options.controllers ?? [],
  })
    .overrideProvider(ENV)
    .useValue(env)
    .overrideProvider(DB)
    .useValue(db)
    .overrideProvider(OBJECT_STORAGE)
    .useValue(storage)
    .overrideProvider(JOB_QUEUE)
    .useValue(queue)
    .overrideProvider(LLM_CLIENT)
    .useValue(llm)
    .overrideProvider(PAGE_FETCHER)
    .useValue(pages)
    .compile();

  const app = configureApp(
    moduleRef.createNestApplication<NestExpressApplication>(),
    env,
  );
  await app.init();

  return {
    app,
    db,
    storage,
    queue,
    llm,
    pages,
    close: async () => {
      await app.close();
      await client.close();
    },
  };
}
