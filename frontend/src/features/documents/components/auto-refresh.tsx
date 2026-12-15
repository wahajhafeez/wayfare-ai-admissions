'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/** While a document is being read, re-fetch the page every few seconds (stops after ~3 minutes). */
export function AutoRefresh({ everyMs = 4000, maxTimes = 45 }: { everyMs?: number; maxTimes?: number }) {
  const router = useRouter();
  useEffect(() => {
    let count = 0;
    const timer = setInterval(() => {
      count += 1;
      if (count > maxTimes) clearInterval(timer);
      else router.refresh();
    }, everyMs);
    return () => clearInterval(timer);
  }, [router, everyMs, maxTimes]);
  return null;
}
