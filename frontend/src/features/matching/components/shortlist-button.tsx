'use client';

import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { setShortlistAction } from '../actions';

export function ShortlistButton({ programId, shortlisted }: { programId: string; shortlisted: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | undefined>();
  return (
    <div className="flex flex-col gap-1">
      <Button
        type="button"
        variant={shortlisted ? 'secondary' : 'primary'}
        pending={pending}
        onClick={() =>
          start(async () => {
            const r = await setShortlistAction(programId, !shortlisted);
            setError(r.status === 'error' ? (r.message ?? 'That didn’t save. Please try again.') : undefined);
          })
        }
      >
        {shortlisted ? 'Remove from my list' : 'Add to my list'}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-status-attention-fg">
          {error}
        </p>
      )}
    </div>
  );
}
