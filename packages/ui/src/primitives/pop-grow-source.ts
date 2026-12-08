// Pop motion, round 2 "open" and "roof": a sheet grows out of what was
// tapped. The tapped sticker notes itself here just before its press opens a
// sheet; the sheet takes the note as it opens (core pop-grow.ts holds the
// mock's numbers, BottomSheet draws the grow). A note older than
// `NOTE_TTL_MS` is stale: that sheet was not opened by this tap.
import type * as React from 'react';
import type { SharedValue } from 'react-native-reanimated';
import type { PopGrowRect } from '@homeup/core';

export interface PopGrowSource {
  /** The sticker's box in the window, and its corner radius. */
  rect: PopGrowRect;
  radius: number;
  /** The sticker's fill, which blends into the sheet's; null for none. */
  color: string | null;
  /** A copy of what the sticker shows, drawn in the growing box and faded out. */
  clone: React.ReactNode;
  /** Grown out of the roof + button (round 2 "roof"). */
  fab: boolean;
  /** Hides the sticker while the sheet is out of it, as the mock does, and shows it again. */
  hide: (hidden: boolean) => void;
  /** The sticker's shown value (1 shown, 0 hidden), when it has one: the sheet shows the sticker again on
   * the UI thread the frame its shrink ends, where `hide` would wait for a busy JS thread (the + stayed
   * missing for 800 ms on the phone). */
  shown?: SharedValue<number>;
}

// Long enough for a busy phone: the sheet's open can come seconds after the press on a slow device
// (4 to 5 s for the NOW card's sheet on the emulator's dev bundle), and a missed note means a plain slide.
// Every press clears or replaces the note, so a stale one can only reach a sheet opened without a tap.
const NOTE_TTL_MS = 8000;
let note: { source: PopGrowSource; at: number } | null = null;

/** The sticker that was just tapped: the next sheet to open grows out of it. */
export function notePopGrowSource(source: PopGrowSource | null): void {
  note = source ? { source, at: Date.now() } : null;
}

/** For a sheet that is opening: the sticker it grows out of, if one was tapped just now. Taken once. */
export function takePopGrowSource(): PopGrowSource | null {
  const n = note;
  note = null;
  if (!n || Date.now() - n.at > NOTE_TTL_MS) return null;
  return n.source;
}

/** Forgets a noted sticker: the page changed, so no sheet that opens now was opened by that tap. */
export function clearPopGrowSource(): void {
  note = null;
}
