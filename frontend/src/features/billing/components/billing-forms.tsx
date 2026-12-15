'use client';

import { useActionState, useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { IDLE } from '@/lib/forms/form-state';
import { completeTestPaymentAction, startCheckoutAction } from '../actions';

/** The key is generated on the server with the page, so a double submit reuses one payment. */
export function BuyAssessmentForm({ idempotencyKey, label }: { idempotencyKey: string; label: string }) {
  const [state, action, pending] = useActionState(startCheckoutAction, IDLE);
  return (
    <form action={action} className="flex flex-col gap-3">
      <FormAlert message={state.message} />
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <Button type="submit" pending={pending}>
        {pending ? 'Starting checkout…' : label}
      </Button>
    </form>
  );
}

export function CompleteTestPaymentButton({ paymentId }: { paymentId: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | undefined>();
  return (
    <div className="flex flex-col gap-3">
      <FormAlert message={error} />
      <Button
        type="button"
        pending={pending}
        onClick={() =>
          start(async () => {
            const r = await completeTestPaymentAction(paymentId);
            if (r.status === 'error') setError(r.message);
          })
        }
      >
        {pending ? 'Confirming…' : 'Confirm test payment'}
      </Button>
    </div>
  );
}
