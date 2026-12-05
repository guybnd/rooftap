'use client';
// Guy, Dec 5: a ticked item is scratched off where it is, then moves down
// to Completed a few seconds later. This hook holds the just-ticked items in
// the open list for SCRATCH_HOLD_MS; unticking one in that time drops the
// hold, and the screen animates the move when the hold ends. Both apps use it.
import * as React from 'react';
import type { ChecklistTaskItem } from '../../types';

/** How long a ticked item stays in its spot before it moves to Completed. */
export const SCRATCH_HOLD_MS = 2600;

export interface ScratchHold {
  /** Items ticked in the last SCRATCH_HOLD_MS: still shown with the open ones. */
  held: ReadonlySet<string>;
  /** Items ticked while this list was on screen: their strike animates in. */
  fresh: ReadonlySet<string>;
  /** Call with the item BEFORE its toggle is written. */
  willToggle: (item: ChecklistTaskItem) => void;
}

export function useScratchHold(holdMs: number = SCRATCH_HOLD_MS): ScratchHold {
  const [held, setHeld] = React.useState<ReadonlySet<string>>(() => new Set());
  const [fresh, setFresh] = React.useState<ReadonlySet<string>>(() => new Set());
  const timers = React.useRef(new Map<string, ReturnType<typeof setTimeout>>());

  React.useEffect(() => {
    const all = timers.current;
    return () => {
      all.forEach((t) => clearTimeout(t));
      all.clear();
    };
  }, []);

  const willToggle = React.useCallback(
    (item: ChecklistTaskItem) => {
      const id = item.id;
      const old = timers.current.get(id);
      if (old) clearTimeout(old);
      timers.current.delete(id);
      if (item.is_done) {
        // Unticked: no hold, no strike.
        setHeld((s) => without(s, id));
        setFresh((s) => without(s, id));
        return;
      }
      setHeld((s) => with_(s, id));
      setFresh((s) => with_(s, id));
      timers.current.set(
        id,
        setTimeout(() => {
          timers.current.delete(id);
          setHeld((s) => without(s, id));
        }, holdMs)
      );
    },
    [holdMs]
  );

  return { held, fresh, willToggle };
}

function with_(set: ReadonlySet<string>, id: string): ReadonlySet<string> {
  if (set.has(id)) return set;
  const next = new Set(set);
  next.add(id);
  return next;
}

function without(set: ReadonlySet<string>, id: string): ReadonlySet<string> {
  if (!set.has(id)) return set;
  const next = new Set(set);
  next.delete(id);
  return next;
}
