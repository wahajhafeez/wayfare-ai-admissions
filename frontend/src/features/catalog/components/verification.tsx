import {
  CONFLICT_MESSAGE,
  DEFAULT_REVERIFY_DAYS,
  type Conflict,
  type ConflictEntityType,
  type Source,
  type SourceRef,
  type VerificationLog,
} from '@wayfare/shared';
import Link from 'next/link';
import { SourceBadge } from '@/components/ui/source-badge';
import { flagConflictAction, reactivateProgramAction, resolveConflictAction, verifySourceAction } from '../actions';
import { ENTITY_LABELS, VERIFICATION_ACTION_LABELS } from '../labels';
import { ActionForm } from './action-form';
import { FormSelect, FormText, FormTextarea } from './fields';

// Verification building blocks (T6). Server components composing client fields.

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

/** "I opened the page today and it still supports every fact citing it." */
export function VerifySourceForm({ sourceId, compact = false }: { sourceId: string; compact?: boolean }) {
  return (
    <ActionForm
      action={verifySourceAction.bind(null, sourceId)}
      submitLabel="Mark re-verified"
      successMessage="Re-verified."
      variant={compact ? 'secondary' : 'primary'}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <FormText
          label="Re-verify again by"
          name="nextVerificationDue"
          type="date"
          defaultValue={inDays(DEFAULT_REVERIFY_DAYS)}
        />
        <FormText label="What you checked (optional)" name="note" placeholder="e.g. deadline unchanged" />
      </div>
    </ActionForm>
  );
}

/**
 * A program the re-verification job flagged: once every fact has been re-checked on its official
 * page, the admin sets it active again here. Until then students see every verdict as "uncertain".
 */
export function ReactivateProgramForm({ programId }: { programId: string }) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-status-progress-fg/30 bg-status-progress-bg p-4">
      <p className="text-sm text-ink">
        <span className="font-medium">A source this program cites changed.</span> Students see it with every verdict
        “uncertain” until you re-check each requirement and deadline on the official page. First mark every source it
        cites re-verified (the button is refused while one is still flagged or stale), then set it active here.
      </p>
      <ActionForm action={reactivateProgramAction.bind(null, programId)} submitLabel="Re-checked — set active" successMessage="Program is active again.">
        <FormText label="What you checked" name="note" maxLength={1000} placeholder="e.g. requirements and deadline unchanged on the program page" />
      </ActionForm>
    </div>
  );
}

/**
 * Flag that another source disagrees with this fact. Records both values; the fact stays as it is
 * until an admin edits it separately.
 */
export function FlagConflictForm({
  entityType,
  entityId,
  source,
  sources,
}: {
  entityType: ConflictEntityType;
  entityId: string;
  source: SourceRef;
  sources: Source[];
}) {
  const others = sources.filter((s) => s.id !== source.id && s.status !== 'retired');
  return (
    <ActionForm action={flagConflictAction} submitLabel="Flag conflict" successMessage="Conflict flagged." variant="secondary" resetOnSuccess>
      <input type="hidden" name="entityType" value={entityType} />
      <input type="hidden" name="entityId" value={entityId} />
      <input type="hidden" name="sourceAId" value={source.id} />
      <FormText label="What disagrees" name="field" placeholder="e.g. Application deadline" />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormText label={`What “${source.title}” says`} name="valueA" />
        <FormText label="What the other source says" name="valueB" />
      </div>
      <FormSelect label="Other source" name="sourceBId" defaultValue="" hint={others.length ? undefined : 'Add the other page under Sources first.'}>
        <option value="" disabled>
          Choose…
        </option>
        {others.map((s) => (
          <option key={s.id} value={s.id}>
            {s.title} — {s.publisher}
          </option>
        ))}
      </FormSelect>
      <FormTextarea label="Note (optional)" name="note" rows={2} />
    </ActionForm>
  );
}

export function ConflictCard({ conflict }: { conflict: Conflict }) {
  return (
    <article className="flex flex-col gap-3 rounded-lg border border-status-attention-bg bg-surface-strong p-4">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-medium text-ink">
          {ENTITY_LABELS[conflict.entityType]} · {conflict.field}
        </p>
        {conflict.programId && (
          <Link href={`/admin/programs/${conflict.programId}`} className="text-sm text-teal hover:underline">
            Open program
          </Link>
        )}
      </header>
      <p className="text-sm font-medium text-status-attention-fg">{CONFLICT_MESSAGE}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {[
          { value: conflict.valueA, source: conflict.sourceA },
          { value: conflict.valueB, source: conflict.sourceB },
        ].map((side) => (
          <div key={side.source.id} className="flex flex-col gap-1 rounded-md bg-paper/60 p-3">
            <p className="font-mono text-sm text-ink">{side.value}</p>
            <SourceBadge source={side.source} />
          </div>
        ))}
      </div>
      {conflict.note && <p className="text-sm text-ink/70">Note: {conflict.note}</p>}
      {conflict.status === 'open' ? (
        <details>
          <summary className="cursor-pointer text-sm text-teal">Resolve</summary>
          <div className="mt-3">
            <ActionForm action={resolveConflictAction.bind(null, conflict.id)} submitLabel="Mark resolved" successMessage="Resolved." variant="secondary">
              <p className="text-sm text-ink/70">
                Resolving doesn’t change the fact. If the fact is wrong, edit it on the program first, then resolve here.
              </p>
              <FormTextarea label="How you resolved it" name="resolutionNote" rows={2} />
            </ActionForm>
          </div>
        </details>
      ) : (
        <p className="text-sm text-status-ok-fg">Resolved: {conflict.resolutionNote}</p>
      )}
    </article>
  );
}

export function VerificationHistory({ logs }: { logs: VerificationLog[] }) {
  if (logs.length === 0) return <p className="text-ink/70">No history yet.</p>;
  return (
    <ol className="flex flex-col divide-y divide-line">
      {logs.map((l) => (
        <li key={l.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2 text-sm">
          <span className="font-mono text-xs text-ink/60">{l.createdAt.slice(0, 16).replace('T', ' ')} UTC</span>
          <span className="font-medium text-ink">{VERIFICATION_ACTION_LABELS[l.action]}</span>
          <span className="text-ink/70">
            {ENTITY_LABELS[l.entityType]} · {l.actorType === 'job' ? 'automatic check' : 'admin'}
          </span>
          {l.note && <span className="w-full text-ink/80">{l.note}</span>}
        </li>
      ))}
    </ol>
  );
}
