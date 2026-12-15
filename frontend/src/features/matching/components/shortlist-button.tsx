'use client';

import { useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { setShortlistAction } from '../actions';

export function ShortlistButton({ programId, shortlisted }: { programId: string; shortlisted: boolean }) {
  const [pending, start] = useTransition();
  return (
    <Button
      type="button"
      variant={shortlisted ? 'secondary' : 'primary'}
      pending={pending}
      onClick={() => start(async () => void (await setShortlistAction(programId, !shortlisted)))}
    >
      {shortlisted ? 'Remove from my list' : 'Add to my list'}
    </Button>
  );
}
