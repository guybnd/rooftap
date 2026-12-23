'use client';

// One sheet's value and open state, kept apart so its exit plays before its
// value goes and it unmounts. The one place that waits for a sheet to leave
// (apps/web/src/lib/sheet-close.test.ts fails a timer written by hand): a
// screen's own timer cleared what the next sheet showed when that one opened
// quickly, and a screen's own save was easy to lose.

import { useCallback, useEffect, useRef, useState } from 'react';
import { MOTION_DURATIONS_MS } from '../tokens';

export interface SheetValueOptions {
  /** How long the sheet takes to leave. 0 where sheets close at once (the web app). */
  exitMs?: number;
}

export interface SheetValue<T> {
  value: T | null;
  open: boolean;
  /** One per opening. As the sheet's React key it gives each opening a fresh form, and never changes while the sheet leaves. */
  key: number;
  /** Opens it with a value. */
  show: (value: T) => void;
  /**
   * Closes it. `then` runs once it has left, for a sheet that opens after this
   * one. A tap beside the sheet while it leaves closes it again, and `then` still runs.
   */
  hide: (then?: () => void) => void;
  /**
   * Closes it and runs `write` once it has left, so the list under it moves
   * only when the sheet is gone. The write is never lost: when the sheet opens
   * again or the screen goes first, it runs at once.
   */
  save: (write: () => void) => void;
}

/** Runs `then` once a sheet that closes by itself (a menu) has left, so two sheets never overlap. */
export function afterSheetLeaves(then: () => void): void {
  setTimeout(then, MOTION_DURATIONS_MS.exit);
}

/** For a sheet with only an open flag: closes it, and runs `then` once it has left. */
export function closeSheetThen(setOpen: (open: boolean) => void, then: () => void): void {
  setOpen(false);
  afterSheetLeaves(then);
}

export function useSheetValue<T>({ exitMs = MOTION_DURATIONS_MS.exit }: SheetValueOptions = {}): SheetValue<T> {
  const [value, setValue] = useState<T | null>(null);
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(0);
  const gone = useRef<ReturnType<typeof setTimeout> | null>(null);
  const next = useRef<(() => void) | undefined>(undefined);
  const writes = useRef<(() => void)[]>([]);

  const forget = () => {
    if (gone.current) clearTimeout(gone.current);
    gone.current = null;
  };
  const write = () => {
    for (const run of writes.current.splice(0)) run();
  };

  const show = useCallback((shown: T) => {
    forget();
    write();
    next.current = undefined;
    setValue(shown);
    setKey((k) => k + 1);
    setOpen(true);
  }, []);

  const hide = useCallback(
    (then?: () => void) => {
      forget();
      setOpen(false);
      if (then) next.current = then;
      const left = () => {
        gone.current = null;
        write();
        setValue(null);
        const after = next.current;
        next.current = undefined;
        after?.();
      };
      if (exitMs > 0) gone.current = setTimeout(left, exitMs);
      else left();
    },
    [exitMs],
  );

  const save = useCallback(
    (run: () => void) => {
      writes.current.push(run);
      hide();
    },
    [hide],
  );

  useEffect(
    () => () => {
      forget();
      write();
    },
    [],
  );

  return { value, open, key, show, hide, save };
}
