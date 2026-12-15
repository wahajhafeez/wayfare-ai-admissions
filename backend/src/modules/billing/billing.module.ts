import { Module } from '@nestjs/common';
import { assertNotProduction, ENV, type Env } from '../../config/env.js';
import { AuditModule } from '../audit/audit.module.js';
import { BillingController } from './billing.controller.js';
import { BillingRepository } from './billing.repository.js';
import { BillingService } from './billing.service.js';
import { DevPaymentProvider, PAYMENT_PROVIDER } from './payment-provider.js';

/** Payments and entitlements (T10). The real provider (D4) replaces DevPaymentProvider via env. */
@Module({
  imports: [AuditModule],
  controllers: [BillingController],
  providers: [
    BillingService,
    BillingRepository,
    {
      provide: PAYMENT_PROVIDER,
      inject: [ENV],
      useFactory: (env: Env) => {
        // Exhaustive on purpose: adding a provider to the env enum must add its case here.
        switch (env.PAYMENT_PROVIDER) {
          case 'dev':
            assertNotProduction(env, 'The test payment provider');
            return new DevPaymentProvider();
        }
      },
    },
  ],
  exports: [BillingService],
})
export class BillingModule {}
