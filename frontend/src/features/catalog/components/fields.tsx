'use client';

import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { SelectField } from '@/components/ui/select-field';
import { TextField } from '@/components/ui/text-field';
import { useFieldError } from './action-form';

type TextProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'name'> & {
  label: string;
  name: string;
  hint?: string;
};

export function FormText(props: TextProps) {
  return <TextField {...props} error={useFieldError(props.name)} />;
}

type SelectProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id' | 'name'> & {
  label: string;
  name: string;
  hint?: string;
  children: ReactNode;
};

export function FormSelect(props: SelectProps) {
  return <SelectField {...props} error={useFieldError(props.name)} />;
}

export function FormTextarea({
  label,
  name,
  hint,
  ...rest
}: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id' | 'name'> & { label: string; name: string; hint?: string }) {
  const error = useFieldError(name);
  const id = `field-${name}-${useId()}`;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {label}
      </label>
      <textarea
        {...rest}
        id={id}
        name={name}
        rows={rest.rows ?? 3}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        className={[
          'rounded-md border bg-surface-strong px-3 py-2.5 text-base text-ink outline-none',
          'focus-visible:ring-2 focus-visible:ring-teal/40',
          error ? 'border-rust' : 'border-line focus-visible:border-teal',
        ].join(' ')}
      />
      {hint && !error && (
        <p id={`${id}-hint`} className="text-xs text-ink/60">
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

/** A group of checkboxes sharing one name (read with FormData.getAll). */
export function FormCheckboxes({
  legend,
  name,
  options,
  defaultValues = [],
}: {
  legend: string;
  name: string;
  options: readonly { value: string; label: string }[];
  defaultValues?: readonly string[];
}) {
  const error = useFieldError(name);
  return (
    <fieldset className="flex flex-col gap-1.5" aria-invalid={error ? true : undefined}>
      <legend className="text-sm font-medium text-ink">{legend}</legend>
      <div className="flex flex-wrap gap-4">
        {options.map((o) => (
          <label key={o.value} className="flex items-center gap-2 text-sm text-ink">
            <input type="checkbox" name={name} value={o.value} defaultChecked={defaultValues.includes(o.value)} className="size-4 accent-teal" />
            {o.label}
          </label>
        ))}
      </div>
      {error && <p className="text-sm text-status-attention-fg">{error}</p>}
    </fieldset>
  );
}

export function FormCheckbox({ label, name, defaultChecked }: { label: string; name: string; defaultChecked?: boolean }) {
  return (
    <label className="flex items-center gap-2 text-sm text-ink">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="size-4 accent-teal" />
      {label}
    </label>
  );
}
