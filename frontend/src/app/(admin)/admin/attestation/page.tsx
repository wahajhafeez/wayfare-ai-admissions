import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SourceBadge } from '@/components/ui/source-badge';
import { StatusTag } from '@/components/ui/status-tag';
import { ActionForm } from '@/features/catalog/components/action-form';
import { AddPanel, AdminSection } from '@/features/catalog/components/admin-section';
import { listSources } from '@/features/catalog/data';
import { saveAttestationRuleAction, saveAttestationStepAction } from '@/features/roadmap/admin-actions';
import { listAttestationRules, listAttestationSteps } from '@/features/roadmap/admin-data';
import { AttestationRuleFields, AttestationStepFields } from '@/features/roadmap/components/attestation-fields';
import { AUTHORITY_LABELS } from '@/features/roadmap/labels';
import { requireRole } from '@/lib/auth/current-user';

export const metadata: Metadata = { title: 'Attestation · Admin' };

export default function AttestationAdminPage() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8">
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-3xl text-ink">Attestation rules</h1>
        <p className="text-ink/80">
          HEC, IBCC, MOFA and embassy steps are data. Add a step with its source, then a rule saying who it applies to.
          Never change a rule in place when a process changes — retire it and add a new one.
        </p>
      </header>
      <Suspense fallback={<p className="text-ink/60">Loading…</p>}>
        <Attestation />
      </Suspense>
    </main>
  );
}

const summarize = (c: Record<string, string[] | undefined>): string => {
  const parts = Object.entries(c)
    .filter(([, v]) => v?.length)
    .map(([k, v]) => `${k}: ${(v ?? []).join(' / ')}`);
  return parts.length ? parts.join(' · ') : 'everyone';
};

async function Attestation() {
  await requireRole('platform_admin');
  const [steps, rules, sources] = await Promise.all([listAttestationSteps(), listAttestationRules(), listSources()]);
  const today = new Date().toISOString().slice(0, 10);
  const stepTitle = new Map(steps.map((s) => [s.id, `${AUTHORITY_LABELS[s.authority]}: ${s.title}`]));

  return (
    <>
      <AddPanel label="+ Add a step">
        <ActionForm action={saveAttestationStepAction.bind(null, null)} submitLabel="Add step" successMessage="Step added." resetOnSuccess>
          <AttestationStepFields sources={sources.data} />
        </ActionForm>
      </AddPanel>
      <AdminSection title="Steps">
        {steps.length === 0 ? (
          <p className="text-ink/70">No steps yet. Research each one on its official page first.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {steps.map((s) => (
              <li key={s.id} className="flex flex-col gap-2 py-3">
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="font-medium text-ink">{s.title}</span>
                  <span className="font-mono text-xs text-ink/60">{AUTHORITY_LABELS[s.authority]}</span>
                </div>
                <SourceBadge source={s.source} />
                <details>
                  <summary className="cursor-pointer text-sm text-teal">Edit</summary>
                  <div className="mt-3">
                    <ActionForm action={saveAttestationStepAction.bind(null, s.id)} submitLabel="Save step" variant="secondary">
                      <AttestationStepFields step={s} sources={sources.data} />
                    </ActionForm>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </AdminSection>

      {steps.length > 0 && (
        <AddPanel label="+ Add a rule">
          <ActionForm action={saveAttestationRuleAction.bind(null, null)} submitLabel="Add rule" successMessage="Rule added." resetOnSuccess>
            <AttestationRuleFields steps={steps} />
          </ActionForm>
        </AddPanel>
      )}
      <AdminSection title="Rules">
        {rules.length === 0 ? (
          <p className="text-ink/70">No rules yet — no step reaches a student until a rule says who it applies to.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {rules.map((r) => {
              const retired = r.activeTo !== null && r.activeTo < today;
              return (
                <li key={r.id} className="flex flex-col gap-2 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-ink/60">#{r.sequence}</span>
                    <span className="font-medium text-ink">{stepTitle.get(r.stepId) ?? 'Unknown step'}</span>
                    {retired && <StatusTag tone="attention">Retired {r.activeTo}</StatusTag>}
                  </div>
                  <p className="font-mono text-xs text-ink/70">applies to {summarize(r.conditions)}</p>
                  {r.dependsOnStepIds.length > 0 && (
                    <p className="text-xs text-ink/70">After: {r.dependsOnStepIds.map((id) => stepTitle.get(id) ?? id).join(', ')}</p>
                  )}
                  <details>
                    <summary className="cursor-pointer text-sm text-teal">Edit</summary>
                    <div className="mt-3">
                      <ActionForm action={saveAttestationRuleAction.bind(null, r.id)} submitLabel="Save rule" variant="secondary">
                        <AttestationRuleFields rule={r} steps={steps} />
                      </ActionForm>
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        )}
      </AdminSection>
    </>
  );
}
