// The time and date pickers (HOUP-722). Guy picked time A "sticker drums with
// quick chips" and date A "sticker calendar with quick chips" on the picker
// pick page (Dec 8 2026, design/pop-pickers). Every number here is the
// mock's own (mocks.css, mocks.js): port them, do not retune them. Both apps
// read this file, so the phone TimePicker (@homeup/ui) and the web one draw
// the same drums.
//
// The kit decides the look (theme-kit.ts `sticker`): 'hard' = Pop by day and
// Vapor at night (ink outline, hard drop), 'soft' = Graphite (no outline,
// soft drop, Geist), 'plain' = the Hearth themes (the theme's primary).
import { GRAPHITE_COLORS } from './graphite-theme';
import { POP_INK, VAPOR } from './pop-theme';
import type { ThemeKit } from './theme-kit';

/** The drums. Sizes in px, times in ms. */
export const PICKER_DRUM = {
  /** One number's row. */
  row: 50,
  /** Rows in view: the picked one and one either side. */
  rows: 3,
  /** The minute drum steps by this. */
  minuteStep: 5,
  /** Drum widths: hour, minutes, AM/PM. */
  hourWidth: 64,
  minuteWidth: 64,
  periodWidth: 72,
  /** The gap between drums. */
  gap: 6,
  /** The numbers: Pop lettering, tabular. AM/PM is smaller. */
  numberSize: 26,
  periodSize: 20,
  /** The number on the band grows a little and takes the band's ink. */
  centreScale: 1.08,
  colourMs: 120,
  scaleMs: 160,
  /** The fade at the top and bottom: solid from 30% to 70% of the drum's height. */
  fade: [0.3, 0.7] as const,
  /** The band behind the picked row. */
  band: { inset: 4, radius: 14, border: 2.5, drop: 3 },
  /** A flick carries on for this long (s) of its speed before it settles. */
  flingSeconds: 0.15,
  /** Settling after a scroll on the web, in ms (the mock's scroll-end wait). */
  settleMs: 120,
} as const;

/** The quick chips above a picker. */
export const PICKER_CHIP = {
  padV: 6,
  padH: 12,
  textSize: 13.5,
  gap: 8,
  /** The gap under the row of chips. */
  below: 14,
  drop: 3,
  border: 2.5,
} as const;

/** What the picker draws for one theme. */
export interface PickerLook {
  kind: 'hard' | 'soft';
  /** The band behind the picked row (and the picked chip). */
  band: string;
  bandOutline: string;
  /** A hard drop's colour, or a soft CSS shadow. */
  bandDrop: { offset: number; color: string } | { soft: string };
  /** The ink of the number on the band, and of a picked chip. */
  bandInk: string;
  /** Numbers off the band. */
  ink: string;
  /** A chip that is not picked. */
  chip: string;
  chipOutline: string;
  chipDrop: { offset: number; color: string } | { soft: string };
  /** 'pop' letters numbers in Archivo Black; 'sans' in Geist 600 (Graphite). */
  face: 'pop' | 'sans';
}

const GRAPHITE_RAISED = '0 1px 1px rgba(0,0,0,0.7), 0 3px 8px rgba(0,0,0,0.5)';
const GRAPHITE_WELL = 'inset 0 0 0 1px rgba(255,255,255,0.07), inset 0 1px 2px rgba(0,0,0,0.6)';

/**
 * The picker for a theme kit, or null for the Hearth picker (theme tokens).
 * `accent` is the screen's Pop accent by day (popPage(hue).accent, lime on
 * Settings), the same colour as the switch and the picked chip nearby.
 */
export function pickerLook(kit: Pick<ThemeKit, 'sticker'>, night: boolean, accent: string): PickerLook | null {
  const B = PICKER_DRUM.band;
  if (kit.sticker === 'soft') {
    return {
      kind: 'soft',
      band: GRAPHITE_COLORS.accent,
      bandOutline: 'transparent',
      bandDrop: { soft: GRAPHITE_RAISED },
      bandInk: GRAPHITE_COLORS.onAccent,
      ink: GRAPHITE_COLORS.text,
      chip: GRAPHITE_COLORS.raised,
      chipOutline: 'transparent',
      chipDrop: { soft: GRAPHITE_WELL },
      face: 'sans',
    };
  }
  if (kit.sticker !== 'hard') return null;
  if (night) {
    return {
      kind: 'hard',
      band: VAPOR.lemon,
      bandOutline: VAPOR.ink,
      bandDrop: { offset: B.drop, color: VAPOR.pink },
      bandInk: VAPOR.ink,
      ink: VAPOR.text,
      chip: VAPOR.ground,
      chipOutline: VAPOR.lavender,
      chipDrop: { offset: PICKER_CHIP.drop, color: VAPOR.lavender },
      face: 'pop',
    };
  }
  return {
    kind: 'hard',
    band: accent,
    bandOutline: POP_INK,
    bandDrop: { offset: B.drop, color: POP_INK },
    bandInk: POP_INK,
    ink: POP_INK,
    chip: '#FFFFFF',
    chipOutline: POP_INK,
    chipDrop: { offset: PICKER_CHIP.drop, color: POP_INK },
    face: 'pop',
  };
}

/** A picker drop as a CSS box-shadow value. */
export function pickerDropCss(drop: PickerLook['bandDrop']): string {
  return 'soft' in drop ? drop.soft : `${drop.offset}px ${drop.offset}px 0px 0px ${drop.color}`;
}

// ── Time: the "HH:MM" 24 h value and the three drums ─────────────────────

/** The hour drum (1 to 12), the minute drum (00 to 55) and AM/PM, as labels. */
export const TIME_DRUM_HOURS: readonly string[] = Array.from({ length: 12 }, (_, i) => String(i + 1));
export const TIME_DRUM_MINUTES: readonly string[] = Array.from({ length: 60 / PICKER_DRUM.minuteStep }, (_, i) =>
  String(i * PICKER_DRUM.minuteStep).padStart(2, '0')
);
export const TIME_DRUM_PERIODS: readonly string[] = ['AM', 'PM'];

/** Hours and minutes from "HH:MM" (or "HH:MM:SS"); 9:00 when it is empty or not a time. */
export function parsePickerTime(value: string | null | undefined): { h: number; m: number } {
  const match = /^(\d{1,2}):(\d{2})/.exec(value ?? '');
  if (!match) return { h: 9, m: 0 };
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h > 23 || m > 59) return { h: 9, m: 0 };
  return { h, m };
}

/** "HH:MM". */
export function pickerTimeValue(h: number, m: number): string {
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Where each drum stands for a value. A minute between steps shows on the nearest step. */
export function timeDrumIndexes(value: string | null | undefined): { hour: number; minute: number; period: number } {
  const { h, m } = parsePickerTime(value);
  const minute = Math.min(TIME_DRUM_MINUTES.length - 1, Math.round(m / PICKER_DRUM.minuteStep));
  return { hour: (h % 12 === 0 ? 12 : h % 12) - 1, minute, period: h < 12 ? 0 : 1 };
}

/** The value after one drum moves: only that drum's part changes. */
export function moveTimeDrum(value: string | null | undefined, drum: 'hour' | 'minute' | 'period', index: number): string {
  const { h, m } = parsePickerTime(value);
  const pm = h >= 12;
  if (drum === 'hour') return pickerTimeValue(((index + 1) % 12) + (pm ? 12 : 0), m);
  if (drum === 'minute') return pickerTimeValue(h, index * PICKER_DRUM.minuteStep);
  return pickerTimeValue((h % 12) + (index === 1 ? 12 : 0), m);
}

/** How long after its last send the picker treats an older time coming back as an echo (a 700 ms save plus the reload). */
export const PICKER_ECHO_MS = 2500;

/**
 * A value back from the parent that the picker sent earlier, but not last, while
 * that last send is fresh: an echo of an older save. After the window an older
 * time is a real change (a reset, another event).
 */
export function isStaleTimeEcho(incoming: string, sent: readonly { t: string; at: number }[], now: number): boolean {
  const last = sent[sent.length - 1];
  if (!last || now - last.at > PICKER_ECHO_MS) return false;
  const k = incoming.slice(0, 5);
  const i = sent.findIndex((s) => s.t.slice(0, 5) === k);
  return i >= 0 && i < sent.length - 1;
}

/** A quick chip's label: "7:30" ("HH:MM" in, 12 h out, no AM/PM, as on the mock). */
export function timeChipLabel(value: string): string {
  const { h, m } = parsePickerTime(value);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')}`;
}

/** Whether a chip is the picked time (seconds ignored). */
export function sameTime(a: string | null | undefined, b: string | null | undefined): boolean {
  return !!a && !!b && a.slice(0, 5) === b.slice(0, 5);
}

/** The drum's offset for a row, and the row an offset rests on (clamped). */
export function drumOffset(index: number): number {
  'worklet';
  return -index * PICKER_DRUM.row;
}
export function drumIndexAt(offset: number, count: number): number {
  'worklet';
  const i = Math.round(-offset / PICKER_DRUM.row);
  return Math.max(0, Math.min(count - 1, i));
}

/** Where a flick settles: its speed carries it on for `flingSeconds`, then it snaps to a row. */
export function drumFlingTarget(offset: number, velocity: number, count: number): number {
  'worklet';
  const i = Math.round(-(offset + velocity * PICKER_DRUM.flingSeconds) / PICKER_DRUM.row);
  return Math.max(0, Math.min(count - 1, i));
}
