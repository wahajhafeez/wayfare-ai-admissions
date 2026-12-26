import { useId } from 'react';
import type { InputHTMLAttributes } from 'react';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'name'> & {
  label: string;
  name: string;
  error?: string | undefined;
  hint?: string | undefined;
};

/** Labelled input with accessible hint/error wiring. One field name per form. */
export function TextField({ label, name, error, hint, className = '', ...input }: Props) {
  // Unique per rendered field: two forms on one page can both have a field called "name".
  const id = `field-${name}-${useId()}`;
  const describedBy = [hint && !error && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {label}
      </label>
      <input
        {...input}
        id={id}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={[
          'rounded-md border bg-paper-deep px-3 py-2.5 text-base text-ink outline-none transition',
          'focus-visible:ring-2 focus-visible:ring-teal/40',
          error ? 'border-rust' : 'border-line-strong focus-visible:border-teal',
          className,
        ].join(' ')}
      />
      {hint && !error && (
        <p id={`${id}-hint`} className="text-xs text-ink-soft">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-sm text-status-attention-fg">
          {error}
        </p>
      )}
    </div>
  );
}
