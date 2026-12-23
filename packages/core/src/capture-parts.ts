// What the web and phone screens of capture and its search results share: labels, options, tones, prop
// types and small helpers. One copy, so a change lands on both
// (apps/web/src/lib/twin-code.test.ts keeps it so).
import type { GroceryItem } from './types';

export type RowPatch<T> = (id: string, patch: Partial<T>) => void;

/** An item to draw as its section's own row. */
export interface LiveRowRef {
  section: string;
  id: string;
  /** A Have it grocery row offered back (the helper's brief): swiping it right hides it for now. */
  onNotNow?: (item: GroceryItem) => void;
  /** A have or bought grocery row gets a one-tap "Need again". */
  needAgain?: boolean;
}
