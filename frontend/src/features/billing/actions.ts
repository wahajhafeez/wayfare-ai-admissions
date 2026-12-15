'use server';

import { requireRole } from '@/lib/auth/current-user';
import { paymentSchema } from '@wayfare/shared';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { ApiError } from '@/lib/api/api-error';
import { apiRequest } from '@/lib/api/client';
import { formStateFromApiError, type FormState } from '@/lib/forms/form-state';

/**
 * Starts checkout. The idempotency key is rendered with the page, so a double click or a retry
 * reuses the same payment instead of charging twice.
 */
export async function startCheckoutAction(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireRole('student'); // never rely on the page or the API alone (defence in depth)
  const key = z.string().min(8).max(200).safeParse(fd.get('idempotencyKey'));
  if (!key.success) return { status: 'error', message: 'Please reload the page and try again.' };
  let url: string | null;
  try {
    const payment = await apiRequest('/billing/assessment/checkout', paymentSchema, {
      method: 'POST',
      headers: { 'Idempotency-Key': key.data },
    });
    url = payment.checkoutUrl;
  } catch (error) {
    if (!(error instanceof ApiError)) console.error('[billing action]', error);
    return formStateFromApiError(error);
  }
  // Only in-app paths (the test checkout) or the provider's https page.
  if (url && (url.startsWith('/assessment/') || url.startsWith('https://'))) redirect(url);
  return { status: 'error', message: 'Checkout is not available right now.' };
}

/** Test mode only: confirms a test payment. The API refuses this with a real provider. */
export async function completeTestPaymentAction(paymentId: string): Promise<FormState> {
  await requireRole('student'); // never rely on the page or the API alone (defence in depth)
  const id = z.uuid().safeParse(paymentId);
  if (!id.success) return { status: 'error', message: 'Unknown payment.' };
  try {
    await apiRequest(`/billing/assessment/test-payments/${id.data}/complete`, null, { method: 'POST' });
  } catch (error) {
    if (!(error instanceof ApiError)) console.error('[billing action]', error);
    return formStateFromApiError(error);
  }
  refresh();
  redirect('/roadmap');
}
