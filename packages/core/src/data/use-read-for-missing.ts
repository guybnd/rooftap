'use client';

// A page's rows are live but what it reads beside them (a file's folder, a
// grocery's own aisle) is not: another member's new folder reached nobody's
// open page, and the file they moved into it showed in no list. The page says
// what its rows name that the last answer lacks, and that is read once more.

import { useEffect, useRef } from 'react';

/** The names in `used` that `known` lacks, sorted into one value; '' for none. */
export function missingNames(used: Iterable<string | null | undefined>, known: ReadonlySet<string>): string {
  const out = new Set<string>();
  for (const name of used) if (name && !known.has(name)) out.add(name);
  return [...out].sort().join('|');
}

/**
 * Runs `read` when `missing` (missingNames) becomes a value it has not asked
 * about, so a name the server does not know either is asked about once.
 * `ready` false: the first answer is not in yet, and may well hold it.
 */
export function useReadForMissing(missing: string | undefined, ready: () => boolean, read: () => void): void {
  const asked = useRef<string | null>(null);
  const now = useRef({ ready, read });
  now.current = { ready, read };
  useEffect(() => {
    if (!missing) {
      asked.current = null;
      return;
    }
    if (asked.current === missing || !now.current.ready()) return;
    asked.current = missing;
    now.current.read();
  }, [missing]);
}
