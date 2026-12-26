import { useId } from 'react';
import type { ReactNode, SelectHTMLAttributes } from 'react';

type Props = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id' | 'name'> & {
  label: string;
  name: string;
  error?: string | undefined;
  hint?: string | undefined;
  children: ReactNode;
};

export function SelectField({ label, name, error, hint, children, className = '', ...select }: Props) {
  // Unique per rendered field: two forms on one page can both have a field called "name".
  const id = `field-${name}-${useId()}`;
  const describedBy = [hint && !error && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {label}
      </label>
      <select
        {...select}
        id={id}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={[
          'rounded-md border bg-paper-deep px-3 py-2.5 text-base text-ink outline-none',
          'focus-visible:ring-2 focus-visible:ring-teal/40',
          error ? 'border-rust' : 'border-line-strong focus-visible:border-teal',
          className,
        ].join(' ')}
      >
        {children}
      </select>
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
