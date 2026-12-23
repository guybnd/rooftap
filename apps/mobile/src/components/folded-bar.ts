// Where the page head's slim bar ends (HOUP-808). A file of its own, so the
// focus links (focus-flash.tsx) can read it without the page scroller.
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PAGE_HEAD } from '@homeup/core';

/** Where a page lands an item it scrolls to: this far under the top of the screen, clear of the folded bar. */
export function useFoldedBarClearance(): number {
  return useSafeAreaInsets().top + PAGE_HEAD.barPx + 8;
}
