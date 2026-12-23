'use client';

// The state of an add or edit sheet: what the fields hold, and what they held
// when the sheet opened. A sheet often stays mounted while it is closed, so
// every opening starts again from `start()`: a second add never shows what the
// last one added. Each item's own form hook (useTaskForm, useCostForm, ...)
// builds on this one; a sheet never re-seeds by hand (the web app's
// sheet-forms.test.ts counts the ones that do).

import { useCallback, useState } from 'react';

export interface ItemForm<T> {
  form: T;
  /** The form as this opening began. */
  start: T;
  /** Changes some fields. */
  set: (patch: Partial<T>) => void;
  /** Changes the form from what it is by then: for two changes in one press. */
  update: (change: (form: T) => T) => void;
  /** Something is different from how it opened. */
  changed: boolean;
  /** Someone tried to save what cannot be saved yet, since it opened. */
  tried: boolean;
  /** Goes up with each such try, over all openings: the item sheet shakes when it changes. */
  nudge: number;
  /** Says no to a save. */
  refuse: () => void;
}

export function useItemForm<T extends object>(open: boolean, start: () => T): ItemForm<T> {
  const [state, setState] = useState(() => {
    const form = start();
    return { form, start: form, tried: false };
  });
  const [nudge, setNudge] = useState(0);
  const [wasOpen, setWasOpen] = useState(open);
  let current = state;
  // Set while drawing, so the first frame of an opening already has the new form.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      const form = start();
      current = { form, start: form, tried: false };
      setState(current);
    }
  }
  const update = useCallback((change: (form: T) => T) => setState((s) => ({ ...s, form: change(s.form) })), []);
  const set = useCallback((patch: Partial<T>) => update((form) => ({ ...form, ...patch })), [update]);
  const refuse = useCallback(() => {
    setState((s) => ({ ...s, tried: true }));
    setNudge((n) => n + 1);
  }, []);
  return {
    form: current.form,
    start: current.start,
    set,
    update,
    changed: JSON.stringify(current.form) !== JSON.stringify(current.start),
    tried: current.tried,
    nudge,
    refuse,
  };
}
