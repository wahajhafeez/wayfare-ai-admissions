'use client';

import { createContext, useActionState, useContext, useEffect, useRef, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { IDLE, type FormState } from '@/lib/forms/form-state';
import { keepValuesOnSubmit } from '@/lib/forms/keep-values-on-submit';

const ErrorsContext = createContext<Record<string, string>>({});

/** The error for one field of the surrounding ActionForm, keyed by its dotted name. */
export const useFieldError = (name: string): string | undefined => useContext(ErrorsContext)[name];

/**
 * A form posting to a server action. Server pages compose it with the Form* fields below, which
 * read their own errors from context, so admin screens stay server components.
 */
export function ActionForm({
  action,
  submitLabel,
  successMessage = 'Saved.',
  resetOnSuccess = false,
  variant = 'primary',
  children,
}: {
  action: (prev: FormState, fd: FormData) => Promise<FormState>;
  submitLabel: string;
  successMessage?: string;
  resetOnSuccess?: boolean;
  variant?: 'primary' | 'secondary';
  children?: ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.status === 'success' && resetOnSuccess) form.current?.reset();
  }, [state, resetOnSuccess]);

  return (
    <form ref={form} action={formAction} onSubmit={keepValuesOnSubmit(formAction)} noValidate className="flex flex-col gap-4">
      <FormAlert message={state.message} />
      <ErrorsContext value={state.fieldErrors ?? {}}>{children}</ErrorsContext>
      <div className="flex items-center gap-3">
        <Button type="submit" variant={variant} pending={pending}>
          {pending ? 'Saving…' : submitLabel}
        </Button>
        {state.status === 'success' && !pending && (
          <p role="status" className="text-sm text-status-ok-fg">
            {successMessage}
          </p>
        )}
      </div>
    </form>
  );
}
