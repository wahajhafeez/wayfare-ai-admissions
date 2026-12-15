import { PAYMENT_STATUSES, PRODUCTS } from '@wayfare/shared';
import {
  char,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './auth.js';
import { createdAt, id, updatedAt } from './columns.js';

export const product = pgEnum('product', PRODUCTS);
export const paymentStatus = pgEnum('payment_status', PAYMENT_STATUSES);

/** One checkout attempt. Money in integer minor units. */
export const payments = pgTable(
  'payments',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    product: product('product').notNull(),
    provider: text('provider').notNull(),
    /** The provider's id for this payment; unique so a webhook can't be applied twice. */
    providerRef: text('provider_ref'),
    amountMinor: integer('amount_minor').notNull(),
    currency: char('currency', { length: 3 }).notNull(),
    status: paymentStatus('status').notNull().default('pending'),
    /** Client-supplied Idempotency-Key, unique per user: a retried checkout returns the same payment. */
    idempotencyKey: text('idempotency_key').notNull(),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('payments_provider_ref_key').on(t.provider, t.providerRef),
    uniqueIndex('payments_user_idempotency_key').on(t.userId, t.idempotencyKey),
    index('payments_user_id_idx').on(t.userId),
  ],
);

/** What a user has paid for. One row per user and product. */
export const entitlements = pgTable(
  'entitlements',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    product: product('product').notNull(),
    paymentId: uuid('payment_id').references(() => payments.id, {
      onDelete: 'restrict',
    }),
    grantedAt: timestamp('granted_at', { withTimezone: true }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('entitlements_user_product_key').on(t.userId, t.product),
    index('entitlements_payment_id_idx').on(t.paymentId),
  ],
);

export type PaymentRow = typeof payments.$inferSelect;
export type EntitlementRow = typeof entitlements.$inferSelect;
