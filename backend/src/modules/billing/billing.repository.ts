import { Inject, Injectable } from '@nestjs/common';
import type { Product } from '@wayfare/shared';
import { and, desc, eq } from 'drizzle-orm';
import { DB, type Database } from '../../database/database.module.js';
import {
  entitlements,
  payments,
  type PaymentRow,
} from '../../database/schema/index.js';

type Tx = Pick<Database, 'insert' | 'update' | 'select'>;

@Injectable()
export class BillingRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  async hasEntitlement(
    userId: string,
    product: Product,
    now: Date,
  ): Promise<boolean> {
    const [row] = await this.db
      .select({ expiresAt: entitlements.expiresAt })
      .from(entitlements)
      .where(
        and(eq(entitlements.userId, userId), eq(entitlements.product, product)),
      )
      .limit(1);
    return !!row && (row.expiresAt === null || row.expiresAt > now);
  }

  async findPayment(
    id: string,
    tx: Tx = this.db,
  ): Promise<PaymentRow | undefined> {
    const [row] = await tx
      .select()
      .from(payments)
      .where(eq(payments.id, id))
      .limit(1);
    return row;
  }

  async findByIdempotencyKey(
    userId: string,
    key: string,
  ): Promise<PaymentRow | undefined> {
    const [row] = await this.db
      .select()
      .from(payments)
      .where(and(eq(payments.userId, userId), eq(payments.idempotencyKey, key)))
      .limit(1);
    return row;
  }

  async latestPending(
    userId: string,
    product: Product,
  ): Promise<PaymentRow | undefined> {
    const [row] = await this.db
      .select()
      .from(payments)
      .where(
        and(
          eq(payments.userId, userId),
          eq(payments.product, product),
          eq(payments.status, 'pending'),
        ),
      )
      .orderBy(desc(payments.createdAt))
      .limit(1);
    return row;
  }

  async insertPayment(
    values: typeof payments.$inferInsert,
  ): Promise<PaymentRow> {
    const [row] = await this.db
      .insert(payments)
      .values(values)
      .onConflictDoNothing()
      .returning();
    if (row) return row;
    // A concurrent request with the same Idempotency-Key won: return its payment.
    const existing = await this.findByIdempotencyKey(
      values.userId,
      values.idempotencyKey,
    );
    if (!existing) throw new Error('Payment insert returned no row');
    return existing;
  }

  async setProviderRef(id: string, providerRef: string): Promise<void> {
    await this.db
      .update(payments)
      .set({ providerRef, updatedAt: new Date() })
      .where(eq(payments.id, id));
  }

  /** Marks a pending payment paid and grants the product, once. Returns false if it wasn't pending. */
  markPaid(id: string, now: Date): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [paid] = await tx
        .update(payments)
        .set({ status: 'paid', paidAt: now, updatedAt: now })
        .where(and(eq(payments.id, id), eq(payments.status, 'pending')))
        .returning();
      if (!paid) return false;
      await tx
        .insert(entitlements)
        .values({
          userId: paid.userId,
          product: paid.product,
          paymentId: paid.id,
          grantedAt: now,
        })
        .onConflictDoNothing();
      return true;
    });
  }
}
