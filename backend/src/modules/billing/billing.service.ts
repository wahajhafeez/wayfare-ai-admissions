import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  ASSESSMENT_INCLUDES,
  ERROR_CODES,
  type AssessmentStatus,
  type Payment,
} from '@wayfare/shared';
import { AppException } from '../../common/http/app.exception.js';
import type { RequestMeta } from '../../common/http/request-meta.js';
import { ENV, type Env } from '../../config/env.js';
import type { PaymentRow } from '../../database/schema/index.js';
import { AuditService } from '../audit/audit.service.js';
import { BillingRepository } from './billing.repository.js';
import { PAYMENT_PROVIDER, type PaymentProvider } from './payment-provider.js';

const PRODUCT = 'one_time_assessment' as const;

/** One-time assessment purchase (T10). Entitlements are granted only when a payment is confirmed. */
@Injectable()
export class BillingService {
  constructor(
    private readonly repo: BillingRepository,
    private readonly audit: AuditService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    @Inject(ENV) private readonly env: Env,
  ) {}

  hasAssessment(userId: string): Promise<boolean> {
    return this.repo.hasEntitlement(userId, PRODUCT, new Date());
  }

  /** Throws 402 unless the student bought the assessment. */
  async requireAssessment(userId: string): Promise<void> {
    if (!(await this.hasAssessment(userId))) {
      throw new AppException(
        HttpStatus.PAYMENT_REQUIRED,
        ERROR_CODES.PAYMENT_REQUIRED,
        'The roadmap is part of the one-time assessment.',
      );
    }
  }

  async status(userId: string): Promise<AssessmentStatus> {
    const [has, pending] = await Promise.all([
      this.hasAssessment(userId),
      this.repo.latestPending(userId, PRODUCT),
    ]);
    return {
      price: {
        amountMinor: this.env.ASSESSMENT_PRICE_MINOR,
        currency: this.env.ASSESSMENT_CURRENCY,
      },
      hasAssessment: has,
      testMode: this.provider.testMode,
      pendingPayment: !has && pending ? this.toPayment(pending) : null,
      includes: ASSESSMENT_INCLUDES,
    };
  }

  /** Idempotent: the same Idempotency-Key always returns the same payment (no double charge). */
  async checkout(
    userId: string,
    idempotencyKey: string,
    meta: RequestMeta,
  ): Promise<Payment> {
    if (await this.hasAssessment(userId)) {
      throw new AppException(
        HttpStatus.CONFLICT,
        ERROR_CODES.CONFLICT,
        'You already have the assessment.',
      );
    }
    const existing = await this.repo.findByIdempotencyKey(
      userId,
      idempotencyKey,
    );
    if (existing) return this.toPayment(existing);
    const payment = await this.repo.insertPayment({
      userId,
      product: PRODUCT,
      provider: this.provider.name,
      amountMinor: this.env.ASSESSMENT_PRICE_MINOR,
      currency: this.env.ASSESSMENT_CURRENCY,
      idempotencyKey,
    });
    if (payment.providerRef) return this.toPayment(payment);
    const checkout = await this.provider.createCheckout({
      paymentId: payment.id,
      amountMinor: payment.amountMinor,
      currency: payment.currency,
      description: 'Wayfare one-time assessment',
    });
    await this.repo.setProviderRef(payment.id, checkout.providerRef);
    await this.audit.record({
      action: 'payment.checkout_started',
      actorUserId: userId,
      entityType: 'payment',
      entityId: payment.id,
      metadata: {
        amountMinor: payment.amountMinor,
        currency: payment.currency,
        provider: payment.provider,
      },
      ip: meta.ip,
      requestId: meta.requestId,
    });
    return {
      ...this.toPayment({ ...payment, providerRef: checkout.providerRef }),
      checkoutUrl: checkout.checkoutUrl,
    };
  }

  /** Development test checkout only: confirms the student's own pending payment. */
  async completeTestPayment(
    userId: string,
    paymentId: string,
    meta: RequestMeta,
  ): Promise<AssessmentStatus> {
    if (!this.provider.testMode) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
        'Not found',
      );
    }
    const payment = await this.repo.findPayment(paymentId);
    if (!payment || payment.userId !== userId) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
        'Payment not found',
      );
    }
    if (await this.repo.markPaid(payment.id, new Date())) {
      await this.audit.record({
        action: 'payment.paid',
        actorUserId: userId,
        entityType: 'payment',
        entityId: payment.id,
        metadata: { provider: payment.provider, testMode: true },
        ip: meta.ip,
        requestId: meta.requestId,
      });
    }
    return this.status(userId);
  }

  private toPayment(row: PaymentRow): Payment {
    return {
      id: row.id,
      product: row.product,
      status: row.status,
      amount: { amountMinor: row.amountMinor, currency: row.currency },
      provider: row.provider,
      checkoutUrl:
        row.status === 'pending' && row.provider === 'dev'
          ? `/assessment/test-checkout/${row.id}`
          : null,
      createdAt: row.createdAt.toISOString(),
      paidAt: row.paidAt?.toISOString() ?? null,
    };
  }
}
