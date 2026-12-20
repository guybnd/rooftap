'use client';

import { useEffect } from 'react';
import { setResumeContext } from './resume-stagger';

/**
 * Tells the catch-up after a return to the app (resume-stagger.ts) where the
 * person is: the section on screen and the sections pinned on the tab bar.
 * Both apps' tab bars call it.
 */
export function useResumeContext(current: string, pinned: readonly string[]): void {
  const key = pinned.join(',');
  useEffect(() => {
    setResumeContext({ current, pinned: key ? key.split(',') : [] });
    // A bar that goes away leaves no stale context behind.
    return () => setResumeContext({ current: null, pinned: [] });
  }, [current, key]);
}
