/**
 * Shown when NEXT_PUBLIC_DEMO_BANNER=1 (a deployment that runs with DEMO_MODE on the API): says
 * plainly that nothing here is live — test checkout, sample documents only, placeholder data.
 * Read at build time; server component, no client JS.
 */
export function DemoBanner() {
  const flag = process.env.NEXT_PUBLIC_DEMO_BANNER;
  if (flag !== '1' && flag !== 'true') return null;
  return (
    <div
      role="note"
      className="border-b border-status-attention-fg/30 bg-status-attention-bg px-4 py-2 text-center text-sm text-status-attention-fg"
    >
      <span className="font-medium">Demo environment.</span> Test checkout only (no money moves), upload{' '}
      <span className="font-medium">sample</span> documents only, and treat every program fact as unverified.
    </div>
  );
}
