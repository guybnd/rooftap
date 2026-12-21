'use client';

// True from the first render where `flag` is true, and for good after that.
// For work a surface needs only once it has shown, and should then keep:
// the capture sheet's search stores open (and sync) from its first open, not
// on every launch, and stay open so a second open does not sync them again.
import { useState } from 'react';

export function useLatched(flag: boolean): boolean {
  const [latched, setLatched] = useState(flag);
  // In render, so the first render with the flag already reads true.
  if (flag && !latched) setLatched(true);
  return latched || flag;
}
