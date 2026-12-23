'use client';

// One sheet's value and open state, kept apart so its exit plays before its
// value goes and it unmounts. For a phone screen that opens several sheets.

import { useCallback, useEffect, useRef, useState } from 'react';
import { MOTION_DURATIONS_MS } from '../tokens';

export function useSheetValue<T>() {
  const [value, setValue] = useState<T | null>(null);
  const [open, setOpen] = useState(false);
  const gone = useRef<ReturnType<typeof setTimeout> | null>(null);
  const next = useRef<(() => void) | undefined>(undefined);
  const forget = () => {
    if (gone.current) clearTimeout(gone.current);
  };
  /** Opens it with a value. */
  const show = useCallback((shown: T) => {
    forget();
    next.current = undefined;
    setValue(shown);
    setOpen(true);
  }, []);
  /**
   * Closes it. `then` runs once it has left, for a sheet that opens after this
   * one. A tap beside the sheet while it leaves closes it again, and `then` still runs.
   */
  const hide = useCallback((then?: () => void) => {
    forget();
    setOpen(false);
    if (then) next.current = then;
    gone.current = setTimeout(() => {
      setValue(null);
      const after = next.current;
      next.current = undefined;
      after?.();
    }, MOTION_DURATIONS_MS.exit);
  }, []);
  useEffect(() => forget, []);
  return { value, open, show, hide };
}
