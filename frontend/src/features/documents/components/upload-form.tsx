'use client';

import {
  DOCUMENT_TYPES,
  EDUCATION_DOCUMENT_TYPES,
  TEST_DOCUMENT_TYPES,
  type DocumentType,
} from '@wayfare/shared';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { ProgressBar } from '@/components/ui/progress-bar';
import { SelectField } from '@/components/ui/select-field';
import { completeUploadAction, discardUploadAction, startUploadAction } from '../actions';
import { DOCUMENT_TYPE_LABELS } from '../labels';
import { precheckFile, putWithProgress, uploadContentType } from '../upload';

export interface LinkOption {
  id: string;
  label: string;
  hasDocument: boolean;
}

type Phase = 'idle' | 'starting' | 'uploading' | 'verifying';

const isEducationType = (t: DocumentType) => (EDUCATION_DOCUMENT_TYPES as readonly string[]).includes(t);
const isTestType = (t: DocumentType) => (TEST_DOCUMENT_TYPES as readonly string[]).includes(t);

export function UploadForm({ qualifications, tests }: { qualifications: LinkOption[]; tests: LinkOption[] }) {
  const [type, setType] = useState<DocumentType>(qualifications.length ? 'transcript' : 'passport');
  const [linkId, setLinkId] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState<string>();
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [success, setSuccess] = useState<string>();
  const fileRef = useRef<HTMLInputElement>(null);

  const busy = phase !== 'idle';

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMessage(undefined);
    setFieldErrors({});
    setSuccess(undefined);

    const file = fileRef.current?.files?.[0];
    if (!file) return setFieldErrors({ file: 'Choose a file to upload.' });
    const problem = precheckFile(file);
    if (problem) return setFieldErrors({ file: problem });
    if (isEducationType(type) && !linkId) return setFieldErrors({ educationRecordId: 'Choose which qualification this is for.' });

    setPhase('starting');
    const start = await startUploadAction({
      type,
      fileName: file.name,
      contentType: uploadContentType(file)!,
      sizeBytes: file.size,
      ...(isEducationType(type) && linkId ? { educationRecordId: linkId } : {}),
      ...(isTestType(type) && linkId ? { testScoreId: linkId } : {}),
    });
    if (!start.ok) {
      setPhase('idle');
      setMessage(start.message);
      setFieldErrors(start.fieldErrors ?? {});
      return;
    }

    setPhase('uploading');
    setProgress(0);
    try {
      await putWithProgress(start.url, start.headers, file, setProgress);
    } catch {
      await discardUploadAction(start.documentId);
      setPhase('idle');
      setMessage('The upload didn’t finish. Check your connection and try again.');
      return;
    }

    setPhase('verifying');
    const done = await completeUploadAction(start.documentId);
    setPhase('idle');
    if (!done.ok) {
      setMessage(done.message);
      return;
    }
    setSuccess(`${DOCUMENT_TYPE_LABELS[type]} uploaded.`);
    if (fileRef.current) fileRef.current.value = '';
    setLinkId('');
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <FormAlert message={message} />
      {success && (
        <p role="status" className="text-sm text-status-ok-fg">
          {success}
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label="Document"
          name="type"
          value={type}
          disabled={busy}
          onChange={(ev) => {
            setType(ev.target.value as DocumentType);
            setLinkId('');
          }}
          error={fieldErrors.type}
        >
          {DOCUMENT_TYPES.map((t) => (
            <option key={t} value={t}>
              {DOCUMENT_TYPE_LABELS[t]}
            </option>
          ))}
        </SelectField>

        {isEducationType(type) && (
          <SelectField
            label="For which qualification?"
            name="educationRecordId"
            value={linkId}
            disabled={busy}
            onChange={(ev) => setLinkId(ev.target.value)}
            error={fieldErrors.educationRecordId}
            hint={qualifications.length ? undefined : 'Add your qualifications on your profile first.'}
          >
            <option value="">Choose…</option>
            {qualifications.map((q) => (
              <option key={q.id} value={q.id}>
                {q.label}
                {q.hasDocument ? '' : ' — nothing uploaded yet'}
              </option>
            ))}
          </SelectField>
        )}

        {isTestType(type) && tests.length > 0 && (
          <SelectField
            label="For which test? (optional)"
            name="testScoreId"
            value={linkId}
            disabled={busy}
            onChange={(ev) => setLinkId(ev.target.value)}
            error={fieldErrors.testScoreId}
          >
            <option value="">Not linked</option>
            {tests.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </SelectField>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="field-file" className="text-sm font-medium text-ink">
          File
        </label>
        <input
          ref={fileRef}
          id="field-file"
          name="file"
          type="file"
          accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
          disabled={busy}
          aria-invalid={fieldErrors.file ? true : undefined}
          aria-describedby="field-file-hint"
          className="text-sm text-ink file:mr-3 file:rounded-md file:border file:border-line file:bg-surface-strong file:px-3 file:py-2 file:text-sm file:text-ink"
        />
        <p id="field-file-hint" className="text-xs text-ink/60">
          PDF, JPG or PNG, up to 10 MB. A clear scan of every page works best.
        </p>
        {fieldErrors.file && <p className="text-sm text-status-attention-fg">{fieldErrors.file}</p>}
      </div>

      {phase === 'uploading' && (
        <div className="flex flex-col gap-1">
          <ProgressBar value={progress * 100} label="Upload progress" />
          <p className="font-mono text-xs text-ink/70">{Math.round(progress * 100)}% uploaded</p>
        </div>
      )}

      <div>
        <Button type="submit" pending={busy}>
          {phase === 'starting'
            ? 'Preparing…'
            : phase === 'uploading'
              ? 'Uploading…'
              : phase === 'verifying'
                ? 'Checking file…'
                : 'Upload'}
        </Button>
      </div>
    </form>
  );
}
