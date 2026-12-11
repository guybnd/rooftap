// A part of a screen that must not redraw for a while, such as one that sits hidden.
//
// Phone Home hides its feed while a shortcut shows one Space, and every redraw of
// Home redrew the hidden feed too: about half a second of a chip tap (HOUP-905).
// While `still` is true the children are not drawn again: what was last drawn stays,
// views and state included. When it turns false they draw again with what is current.
// Hiding them is the caller's job, with a style on a view around this one.
import * as React from 'react';

type StillWhileProps = { still: boolean; children: React.ReactNode };

function Same({ children }: StillWhileProps) {
  return <>{children}</>;
}

/** React.memo's "same as before" test: skip a redraw while `still` is on (also the redraw that turns it on). */
export function stillWhileSame(_before: { still: boolean }, now: { still: boolean }): boolean {
  return now.still;
}

/** Skips a redraw while `still` stays true (and on the redraw that turns it on, since nothing in it changed then). */
export const StillWhile = React.memo(Same, stillWhileSame);
