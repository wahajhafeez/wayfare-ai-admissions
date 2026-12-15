import type { ButtonHTMLAttributes } from 'react';

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary';
  pending?: boolean;
};

const VARIANTS = {
  primary: 'bg-teal text-white hover:bg-teal-strong',
  secondary: 'border border-line bg-white text-ink hover:bg-paper-deep',
} as const;

export function Button({ variant = 'primary', pending = false, className = '', children, disabled, ...rest }: Props) {
  return (
    <button
      {...rest}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      className={[
        'inline-flex items-center justify-center rounded-md px-4 py-2.5 text-sm font-medium transition',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40',
        'disabled:cursor-not-allowed disabled:opacity-60',
        VARIANTS[variant],
        className,
      ].join(' ')}
    >
      {children}
    </button>
  );
}
