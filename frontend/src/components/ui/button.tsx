import type { ButtonHTMLAttributes } from 'react';

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** primary: filled accent. secondary: quiet, on the sheet. ghost: accent text only. */
  variant?: 'primary' | 'secondary' | 'ghost';
  size?: 'md' | 'sm';
  pending?: boolean;
};

const VARIANTS = {
  primary: 'border border-teal bg-teal text-on-teal hover:border-teal-strong hover:bg-teal-strong',
  secondary: 'border border-line-strong bg-paper-deep text-ink hover:bg-teal-tint',
  ghost: 'border border-transparent bg-transparent text-teal hover:bg-teal-tint hover:text-teal-strong',
} as const;

const SIZES = {
  md: 'rounded-lg px-4 py-2.5 text-sm',
  sm: 'rounded-md px-3 py-1.5 text-[13px]',
} as const;

export function Button({ variant = 'primary', size = 'md', pending = false, className = '', children, disabled, ...rest }: Props) {
  return (
    <button
      {...rest}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      className={[
        'inline-flex items-center justify-center gap-1.5 font-medium transition active:scale-[.98]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40',
        'disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100',
        SIZES[size],
        VARIANTS[variant],
        className,
      ].join(' ')}
    >
      {children}
    </button>
  );
}
