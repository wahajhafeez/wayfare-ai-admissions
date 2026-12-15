import { Global, Module } from '@nestjs/common';
import { assertNotProduction, ENV, type Env } from '../config/env.js';
import { MALWARE_SCANNER, NoopMalwareScanner } from './malware-scanner.js';
import { OBJECT_STORAGE } from './object-storage.js';
import { S3ObjectStorage } from './s3-object-storage.js';

@Global()
@Module({
  providers: [
    {
      provide: OBJECT_STORAGE,
      inject: [ENV],
      useFactory: (env: Env) => new S3ObjectStorage(env),
    },
    {
      provide: MALWARE_SCANNER,
      inject: [ENV],
      useFactory: (env: Env) => {
        // Only the no-op scanner exists today (D9); it must never guard real uploads.
        switch (env.MALWARE_SCANNER) {
          case 'none':
            assertNotProduction(env, 'Running without a malware scanner');
            return new NoopMalwareScanner();
        }
      },
    },
  ],
  exports: [OBJECT_STORAGE, MALWARE_SCANNER],
})
export class StorageModule {}
