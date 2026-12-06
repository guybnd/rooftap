'use client';
// Check-off (Guy's pick C, Dec 6): while a just-ticked item waits in place,
// a tilted Done sticker slams onto the end of its row (CSS `.done-stamp` in
// globals.css), with one firm haptic on impact. Rows render it only while
// the item is held, so the Completed list stays calm. Timings: core
// DONE_STAMP. Phone twin: packages/ui done-stamp.tsx.
import { useEffect } from 'react';
import { DONE_STAMP } from '@homeup/core';
import { commit } from '@/lib/haptics';

export function DoneStamp() {
  useEffect(() => {
    const hit = setTimeout(commit, DONE_STAMP.delayMs + DONE_STAMP.slamMs * DONE_STAMP.hitAt);
    return () => clearTimeout(hit);
  }, []);
  return (
    <span className="done-stamp" aria-hidden>
      Done
    </span>
  );
}
