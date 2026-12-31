// A bright block in one hue: a card or a tile whose whole face wears the
// colour, lettered in ink under Pop. Guy's picks for Health's week (mock
// "The week, then the workouts"): the corners, drops and type are the mock's.
// Drawn by `HueBlock`, `HueStat`, `WeekSquares` and `WeekBars` on the phone and the web.
import type { ComponentType } from 'react';
import type { SectionHue } from './section-hues';

/** Corners run top left, top right, bottom right, bottom left. */
export const HUE_BLOCK = {
  line: 2.5,
  /** The mock's `.big`. */
  card: { corners: [26, 28, 24, 29], drop: 'xl', padX: 16, padY: 14 },
  /** The mock's `.tile`. */
  tile: { corners: [20, 22, 19, 23], drop: 'm', padX: 13, padY: 12 },
} as const;

export type HueBlockSize = 'card' | 'tile';

/** The number tile's type: icon and name, the number, a line under it. */
export const HUE_STAT = { iconPx: 17, iconGap: 7, labelPx: 13.5, valuePx: 25, valueTop: 6, captionPx: 13, captionTop: 2 } as const;

export interface HueStatProps<I = ComponentType<{ size?: number; className?: string }>> {
  hue: SectionHue;
  Icon: I;
  label: string;
  value: string;
  caption: string;
  /** Opens what is behind the number. */
  onPress?: () => void;
  open?: boolean;
}

/** Seven squares, one a day. */
export const WEEK_SQUARES = { box: 36, corners: [13, 15, 12, 16], line: 2.5, iconPx: 18, gap: 6, top: 10, letterPx: 12, letterGap: 5, titlePx: 20 } as const;

/** One day of the week card: its letter, the name a screen reader hears, and what fills its square. */
export interface WeekSquare<I = ComponentType<{ size?: number; className?: string }>> {
  key: string;
  letter: string;
  /** "Monday, Swim" or "Wednesday, nothing". */
  label: string;
  Icon: I | null;
}

/** Seven bars on a plain card, one a day (the mock's `.cols`). */
export const WEEK_BARS = { height: 112, barPx: 72, leastPx: 8, corners: [8, 9, 7, 9], line: 2, gap: 7, top: 10, letterPx: 12, letterGap: 5, titlePx: 16, notePx: 13, padX: 15, padY: 14 } as const;

export interface WeekBar {
  key: string;
  letter: string;
  /** "Monday, 8,120 steps". */
  label: string;
  /** Its height against the tallest day, 0 to 1. Null: nothing measured. */
  share: number | null;
  today: boolean;
}

export interface WeekBarsProps {
  hue: SectionHue;
  title: string;
  /** The average, beside the title. */
  note: string;
  bars: readonly WeekBar[];
}

/** A bar's height. A measured day is never as low as an empty one. */
export const weekBarPx = (share: number | null) => (share == null ? WEEK_BARS.leastPx : Math.max(WEEK_BARS.leastPx * 1.5, Math.round(share * WEEK_BARS.barPx)));
