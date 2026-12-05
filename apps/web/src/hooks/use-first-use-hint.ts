'use client';

import { useEffect, useState } from 'react';

/**
 * A how-to line ("Double-click a time slot to add...") that shows on the
 * first visit only. A screen that needs a standing sentence is not clear, so
 * after that first look the hint goes and the screen speaks for itself. Empty
 * pages keep their own hint in the empty state.
 *
 * Returns false on the server and the first render, so a hint never flashes
 * for someone who has seen it.
 */
export function useFirstUseHint(key: string): boolean {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const storageKey = `rooftap.hint-seen.${key}`;
    try {
      if (localStorage.getItem(storageKey)) return;
      localStorage.setItem(storageKey, '1');
      setShow(true);
    } catch {
      // Storage off (private mode): show nothing rather than nag every visit.
    }
  }, [key]);
  return show;
}
