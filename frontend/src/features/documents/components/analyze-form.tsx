'use client';

import { useActionState } from 'react';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { IDLE } from '@/lib/forms/form-state';
import { analyzeDocumentAction } from '../actions';

/** Nothing reaches the AI reader until the student ticks the box (CLAUDE.md §12). */
export function AnalyzeForm({ documentId, again = false }: { documentId: string; again?: boolean }) {
  const [state, action, pending] = useActionState(analyzeDocumentAction, IDLE);
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="id" value={documentId} />
      <label className="flex items-start gap-2 text-sm text-ink">
        <input type="checkbox" name="consent" required className="mt-1 accent-teal" />
        <span>
          I agree to Wayfare’s AI reader (Google Gemini) processing this document to fill in my profile. I’ll
          check what it reads before relying on it. Until Wayfare runs on a paid plan, upload sample documents only.
        </span>
      </label>
      <FormAlert message={state.status === 'error' ? state.message : undefined} />
      <div>
        <Button type="submit" pending={pending}>
          {again ? 'Read it again' : 'Read with AI'}
        </Button>
      </div>
    </form>
  );
}
