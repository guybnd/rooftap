// What the web and phone copies of a shared part have in common: prop types,
// tones, sizes and small helpers. The web part is in apps/web/src/components,
// the phone part in packages/ui. One copy here, so the two take the same props
// (apps/web/src/lib/twin-code.test.ts keeps it so).
import type * as React from 'react';
import type { PopStatus } from './pop-theme';
import type { Wear } from './repeats';
import type { SectionHue } from './section-hues';
import type { PickerOption } from './types';
import { parseQuantity } from './modules/groceries/groceries';

export const MICRO_LABEL_CLASS = 'px-1 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground';

export interface CommentLineProps {
  name: string;
  text: string;
  /** How many comments beyond the one shown. */
  more: number;
  unread: boolean;
  onOpen: () => void;
  className?: string;
}

export interface DatePickerProps {
  /** "YYYY-MM-DD", or '' for no date (the calendar opens on this month). */
  value: string;
  onChange: (value: string) => void;
  /** The field's name, shown left of the picked day in words. */
  label?: string;
  /** The first and last day that may be picked ("YYYY-MM-DD"). */
  min?: string | null;
  max?: string | null;
  /** Year bounds, for callers that think in years (birthdays, renewals). */
  minYear?: number;
  maxYear?: number;
  /** The field may be empty: a "No date" chip clears it, and this reads in place of a day. */
  emptyLabel?: string;
  /** Leave out the quick chips (a sheet that has its own). Shown by default. */
  chips?: boolean;
  /** Marks days that have something on them with a small dot. */
  hasItems?: (iso: string) => boolean;
  className?: string;
}

export function calendarDateOf(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export interface TimePickerProps {
  /** "HH:MM" 24 h (or "HH:MM:SS"); the drums start on 9:00 when it is empty. */
  value: string;
  onChange: (value: string) => void;
  /** Quick chips over the drums, as "HH:MM" ("07:30"). None by default. */
  presets?: readonly string[];
  className?: string;
}

export function dragNumberText(value: number, precision: number, trim = false): string {
  if (precision <= 0) return String(value);
  const fixed = value.toFixed(precision);
  return trim ? String(parseFloat(fixed)) : fixed;
}

/**
 * The value a number field's typed text gives when it closes. Text left as it
 * opened (dragNumberText of `value`), and text that is no number, keep the
 * value exactly: looking at 0.333 or at an amount over the field's maximum
 * never rounds or clamps it. A fraction ("1/2") and a decimal comma ("1,5")
 * read as they do in the grocery list's add bar.
 */
export function dragNumberValue(
  draft: string,
  value: number | null,
  field: { min: number; max: number; precision: number; trim?: boolean; allowEmpty?: boolean },
): number | null {
  const text = draft.trim();
  if (text === (value != null ? dragNumberText(value, field.precision, field.trim) : '')) return value;
  const typed = text ? (parseQuantity(text) ?? parseFloat(text)) : 0;
  if (!text && field.allowEmpty !== false) return null;
  if (!Number.isFinite(typed)) return value;
  const factor = 10 ** field.precision;
  return Math.round(Math.max(field.min, Math.min(field.max, typed)) * factor) / factor;
}

/** A chip on the quick line. Its editor opens in the tray. */
export interface ItemSheetQuickField {
  id: string;
  /** The chip's words: the field's value ("Tomorrow", "Guy"). */
  label: string;
  /** Small leading glyph or face. */
  icon?: React.ReactNode;
  /** The value differs from "nothing set" (draws the chip in its set state). */
  set?: boolean;
  /** Words in the title set this value: the chip lights with them. */
  lit?: boolean;
  /** The tray's heading ("Due"). */
  trayLabel: string;
  editor: React.ReactNode;
}

/** Words in the title that set a field: lit in place (core matchTitleWords). */
export interface ItemSheetTitleMark {
  start: number;
  end: number;
}

export interface WearBarProps {
  wear: Wear;
  className?: string;
  /** The item's own colour, in place of the tone's. */
  hue?: SectionHue;
  /** Pop: the bar's height. */
  heightPx?: number;
  /** What a screen reader calls it; "Wear" when left out. */
  label?: string;
}

export interface PropertyRowProps {
  id: string;
  /** A PropertyIcon or a face. */
  leading: React.ReactNode;
  label: string;
  /** Right-aligned value words (E2). */
  value?: string;
  /** False draws the value muted ("Never", "None"). Default true. */
  valueSet?: boolean;
  /** A small problem with this value, said under the label. */
  error?: string | null;
  /** A control that lives in the row itself (a three-way segment). The row then never opens. */
  control?: React.ReactNode;
  /** The editor that opens under the row. */
  children?: React.ReactNode;
  /** A second line under the label. */
  sub?: string;
  /** A control beside a row that still opens (a call button). It takes the chevron's place. */
  action?: React.ReactNode;
  /** 'lg': a check's sheet, a taller row that reads like a list item, with no value or chevron. */
  size?: 'md' | 'lg';
  /**
   * The value said in full under the label while the row is closed and set
   * (the whole note, the files, the latest comment), in place of the short value (S3).
   */
  detail?: React.ReactNode;
  /** While the value is still loading, the row stays in the list it is in, so it never moves (and reloads) on its first empty frame. */
  pending?: boolean;
}

export interface ChoiceOption<T extends string> {
  value: T;
  label: string;
}

export interface PersonOption {
  /** '' for Anyone. */
  id: string;
  name: string;
  face: React.ReactNode;
}

export type LeadingTileSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

/** Steers the Pop stack from outside (Home's today bar and the row under the card, HOUP-884). */
export interface NowCardPagerHandle {
  /**
   * Brings this item's card on top, along the today bar. Each move returns the id of the
   * card it heads for, or null when the stack refuses it (a card is in flight), so the bar's
   * mark can set off with the move and not wait for the card to land (HOUP-916).
   */
  goTo: (id: string) => string | null;
  next: () => string | null;
  back: () => string | null;
}

export interface ProgressBarProps {
  /** Numerator (e.g. ingredients you have). */
  value: number;
  /** Denominator (e.g. total ingredients). 0 renders an empty bar (no NaN). */
  total: number;
  /** Where the value is expected to end up (e.g. paid so far, then what is still to come). Drawn faint past `value`. */
  expected?: number;
  /** Bar fill colour class. Default success (theme token). */
  fillClassName?: string;
  /** Track background class. */
  trackClassName?: string;
  className?: string;
  /** Pop: what the fill means (fine, low, over). A status fill keeps one colour day and night. */
  status?: PopStatus;
}

export type PulseTileTone = 'neutral' | 'success' | 'warning' | 'danger';

export const PULSE_VALUE_CLASS: Record<PulseTileTone, string> = {
  neutral: 'text-foreground',
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-destructive',
};

export const PULSE_FILL_CLASS: Record<PulseTileTone, string> = {
  neutral: 'bg-primary',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-destructive',
};

export interface SearchablePickerProps {
  options: PickerOption[];
  value: string | null;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  /** Pin the top N options (in input order) under a "Recent" header when not searching. */
  recentCount?: number;
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
}

export interface PickerSection {
  header: { label: string; color?: string } | null;
  options: PickerOption[];
}

export function pickerMatches(opt: PickerOption, q: string): boolean {
  const hay = `${opt.primary} ${opt.secondary ?? ''} ${opt.searchText ?? ''}`.toLowerCase();
  return hay.includes(q);
}

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  /** What a screen reader says, when the label holds a mark such as a dot. */
  ariaLabel?: string;
  icon?: React.ReactNode;
}

/** Sparks around the landed thumb: angle (deg) and size (px), alternating so the burst doesn't read as a stamp. */
export const SLIDE_SPARKS = [0, 45, 90, 135, 180, 225, 270, 315].map((deg, i) => ({ deg: deg + 22.5, size: i % 2 ? 5 : 7 }));

/** A whole number that is typed: "Every 6 months" (`useCountText`). */
export interface CountInputProps {
  value: number;
  /** Gets the digits as typed, "" when it is cleared. The form decides what they mean. */
  onChangeText: (digits: string) => void;
  /** For screen readers, where no label points at it. */
  label?: string;
  id?: string;
}

export interface SwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  disabled?: boolean;
  className?: string;
}

export interface TabGlideTarget {
  /** Centre of the active tab's face, in the bar's own coordinates. */
  cx: number;
  cy: number;
}

/** One row's undo record: its id and the fields to write back on Undo. */
export interface UndoablePatch<Row> {
  id: string;
  revert: Partial<Row>;
}
