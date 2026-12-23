'use client';

// One device preference (local-prefs.ts) as screen state, for both apps: a
// view mode, a fold. The first client frame already has the kept value, and
// the server render has the fallback, so the web page hydrates cleanly.

import { useCallback, useState, useSyncExternalStore } from 'react';
import { localPrefKey, readLocalPref, writeLocalPref, type LocalPrefName } from '../local-prefs';

const noChange = () => () => {};

/**
 * `parse` turns what is kept (null for nothing) into the value; define it
 * outside the component. `set` shows the new value at once and keeps it, and
 * with storage off it holds for this visit.
 */
export function useLocalPref<T extends string>(name: LocalPrefName, parse: (raw: string | null) => T): [T, (next: T) => void] {
  localPrefKey(name); // a name that needs a suffix, or no such name, fails here and not on the first write
  const kept = useSyncExternalStore(
    noChange,
    () => readLocalPref(name),
    () => null,
  );
  const [chosen, setChosen] = useState<T | null>(null);
  const set = useCallback(
    (next: T) => {
      setChosen(next);
      writeLocalPref(name, next);
    },
    [name],
  );
  return [chosen ?? parse(kept), set];
}
