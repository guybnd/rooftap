'use client';

import { useEffect, useState } from 'react';
import { readLocalPref, writeLocalPref } from '@/lib/local-prefs-web';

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
    // Storage off (private mode): the write keeps nothing, so a reader that
    // cannot tell shows nothing rather than nag every visit.
    if (readLocalPref('hints.seen', key)) return;
    writeLocalPref('hints.seen', '1', key);
    if (readLocalPref('hints.seen', key)) setShow(true);
  }, [key]);
  return show;
}
