'use client';

import { useSyncExternalStore } from 'react';

type Theme = 'light' | 'dark';

const ATTR = 'data-theme';

function readTheme(): Theme {
  const set = document.documentElement.getAttribute(ATTR);
  if (set === 'dark' || set === 'light') return set;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** Re-renders when the visitor's pick (the attribute) or the system theme changes. */
function subscribe(onChange: () => void) {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  media.addEventListener('change', onChange);
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: [ATTR] });
  return () => {
    media.removeEventListener('change', onChange);
    observer.disconnect();
  };
}

/**
 * Light / dark switch. Follows the system until the visitor picks one; the pick is kept per
 * browser (localStorage, best effort) and applied before paint by the script in app/layout.tsx.
 */
export function ThemeToggle({ className = '' }: { className?: string }) {
  // null on the server and during hydration: only the browser knows the visitor's theme.
  const theme = useSyncExternalStore<Theme | null>(subscribe, readTheme, () => null);

  const toggle = () => {
    const next: Theme = readTheme() === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute(ATTR, next);
    try {
      localStorage.setItem('wf-theme', next);
    } catch {
      // Private mode or storage disabled: the choice lasts for this page only.
    }
  };

  const dark = theme === 'dark';
  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={theme === null ? undefined : dark}
      aria-label="Dark theme"
      title={dark ? 'Switch to the light theme' : 'Switch to the dark theme'}
      className={[
        'grid size-9 shrink-0 place-items-center rounded-full border border-line-strong text-ink transition',
        'hover:bg-teal-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40',
        className,
      ].join(' ')}
    >
      {theme === null ? (
        <span aria-hidden className="size-4" />
      ) : dark ? (
        <svg viewBox="0 0 24 24" className="size-4" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" className="size-4" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
        </svg>
      )}
    </button>
  );
}
