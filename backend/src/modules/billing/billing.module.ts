import { Module } from '@nestjs/common';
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
    { provide: PAYMENT_PROVIDER, useClass: DevPaymentProvider },
  ],
  exports: [BillingService],
})
export class BillingModule {}
