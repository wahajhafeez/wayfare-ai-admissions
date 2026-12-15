import { Injectable } from '@nestjs/common';

export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');

export interface CheckoutRequest {
  paymentId: string;
  amountMinor: number;
  currency: string;
  description: string;
}

/**
 * A payment provider (D4: JazzCash, Easypaisa, Safepay, PayFast… decided in Phase 2). Creates a
 * hosted checkout and verifies webhooks. Card details never touch Wayfare.
 */
export interface PaymentProvider {
  readonly name: string;
  readonly testMode: boolean;
  createCheckout(
    req: CheckoutRequest,
  ): Promise<{ providerRef: string; checkoutUrl: string }>;
}

/** Development only: "checkout" is an in-app test page; no money moves. Refused in production. */
@Injectable()
export class DevPaymentProvider implements PaymentProvider {
  readonly name = 'dev';
  readonly testMode = true;

  createCheckout(req: CheckoutRequest) {
    return Promise.resolve({
      providerRef: `dev_${req.paymentId}`,
      checkoutUrl: `/assessment/test-checkout/${req.paymentId}`,
    });
  }
}
