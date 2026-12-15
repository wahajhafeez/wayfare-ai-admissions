import { z } from 'zod';

// One-time assessment payment (T10). Provider-agnostic: the real Pakistani provider (D4) plugs in
// behind a port; development uses a clearly labelled test checkout. Money is integer minor units.

export const PRODUCTS = ['one_time_assessment'] as const;
export const PAYMENT_STATUSES = ['pending', 'paid', 'failed', 'cancelled'] as const;
export const productSchema = z.enum(PRODUCTS);
export const paymentStatusSchema = z.enum(PAYMENT_STATUSES);
export type Product = z.infer<typeof productSchema>;
export type PaymentStatus = z.infer<typeof paymentStatusSchema>;

export const moneySchema = z.object({ amountMinor: z.number().int().nonnegative(), currency: z.string().length(3) });
export type Money = z.infer<typeof moneySchema>;

export const paymentSchema = z.object({
  id: z.uuid(),
  product: productSchema,
  status: paymentStatusSchema,
  amount: moneySchema,
  provider: z.string(),
  /** Where to send the student to pay. For the development provider, an in-app test page. */
  checkoutUrl: z.string().nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  paidAt: z.iso.datetime({ offset: true }).nullable(),
});
export type Payment = z.infer<typeof paymentSchema>;

export const assessmentStatusSchema = z.object({
  price: moneySchema,
  hasAssessment: z.boolean(),
  /** The provider is the development test checkout — no real money moves. */
  testMode: z.boolean(),
  pendingPayment: paymentSchema.nullable(),
  includes: z.array(z.string()),
});
export type AssessmentStatus = z.infer<typeof assessmentStatusSchema>;

export const ASSESSMENT_INCLUDES = [
  'Your full week-by-week roadmap for your shortlisted programs',
  'Your attestation checklist (HEC, IBCC, MOFA and embassy steps that apply to you)',
  'A task board to track every step until you submit',
];

/** Formats integer minor units, e.g. 500000 PKR → "Rs 5,000". */
export const formatMoney = (m: Money): string =>
  new Intl.NumberFormat('en-PK', { style: 'currency', currency: m.currency, maximumFractionDigits: 0 }).format(m.amountMinor / 100);
