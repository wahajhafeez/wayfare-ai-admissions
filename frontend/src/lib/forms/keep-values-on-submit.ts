import { startTransition, type FormEvent } from 'react';

/**
 * React 19 resets a `<form action={…}>` after every submit, so when the API returns field errors
 * the student loses everything they typed (and controlled selects show a stale option).
 * Submitting through onSubmit keeps the values. Keep `action` on the form too: without JS it
 * still submits, and React skips it whenever onSubmit calls preventDefault.
 */
export function keepValuesOnSubmit(action: (fd: FormData) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const fd = new FormData(event.currentTarget, submitter);
    startTransition(() => action(fd));
  };
}
