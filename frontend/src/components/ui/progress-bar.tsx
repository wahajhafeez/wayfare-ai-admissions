/** Brass = progress. Purely visual; pair it with a text label. */
export function ProgressBar({ value, label }: { value: number; label: string }) {
  const clamped = Math.min(100, Math.max(0, Math.round(value)));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      className="h-2 w-full overflow-hidden rounded-full bg-line"
    >
      <div
        className="h-full rounded-full bg-[linear-gradient(90deg,var(--brass),color-mix(in_srgb,var(--brass)_70%,var(--teal)))] transition-[width] duration-300"
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}
