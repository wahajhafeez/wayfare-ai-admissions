import { Global, Module } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';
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
    // Only the no-op scanner exists today; env validation refuses it in production (D9).
    { provide: MALWARE_SCANNER, useClass: NoopMalwareScanner },
  ],
  exports: [OBJECT_STORAGE, MALWARE_SCANNER],
})
export class StorageModule {}
