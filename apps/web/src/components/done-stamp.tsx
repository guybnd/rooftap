'use client';
// Check-off (Guy's pick C, Dec 6): while a just-ticked item waits in place,
// a tilted Done sticker slams onto the end of its row (CSS `.done-stamp` in
// globals.css), with one firm haptic on impact. Rows render it only while
// the item is held, so the Completed list stays calm. Timings: core
// DONE_STAMP. Phone twin: packages/ui done-stamp.tsx.
import { useEffect, useRef } from 'react';
import { DONE_STAMP } from '@homeup/core';
import { commit } from '@/lib/haptics';
import { prefersReducedMotion } from '@/components/ui/slide-to-complete';
import { useDoneFlare } from '@/components/done-flare';

export interface DoneStampProps {
  /** The big stamp that lands on Home's card (Hearth 8.2), not the small one on a row. */
  big?: boolean;
  /** Wait this long before it drops. */
  delayMs?: number;
  /** Called as it lands, with the haptic. */
  onHit?: () => void;
  /**
   * Under theme kit `done: 'flare'` there is no stamp and the hit is at once.
   * A row that already fired its own haptic at the tick passes `quiet`, so the
   * two do not double.
   */
  quiet?: boolean;
}

export function DoneStamp({ big, delayMs = DONE_STAMP.delayMs, onHit, quiet }: DoneStampProps = {}) {
  // Theme kit `done: 'flare'` (Graphite) marks a tick with DoneTick's flare instead: no stamp, the hit at once.
  const flare = useDoneFlare();
  const hitRef = useRef(onHit);
  hitRef.current = onHit;
  useEffect(() => {
    const land = () => {
      if (!(flare && quiet)) commit();
      hitRef.current?.();
    };
    if (flare || prefersReducedMotion()) {
      land();
      return;
    }
    const hit = setTimeout(land, delayMs + DONE_STAMP.slamMs * DONE_STAMP.hitAt);
    return () => clearTimeout(hit);
  }, [delayMs, flare, quiet]);
  if (flare) return null;
  return (
    <span className={big ? 'done-stamp is-big' : 'done-stamp'} style={delayMs === DONE_STAMP.delayMs ? undefined : { animationDelay: `${delayMs}ms` }} aria-hidden>
      Done
    </span>
  );
}
