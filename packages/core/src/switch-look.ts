// The on/off switch (HOUP-695). Guy picked look C "big knob with a mark" and
// on colour A "the screen accent" on the switch pick page (Dec 8 2026,
// design/pop-switch). Every number here is the mock's own: port them, do not
// retune them. Both apps read this file, so the phone Switch (@homeup/ui) and
// the web Switch (globals via switchCss) draw the same switch.
//
// The kit decides the look (theme-kit.ts `sticker`): 'hard' = Pop by day and
// Vapor at night (ink outlines, hard drops, sinks on press), 'soft' =
// Graphite (same shape, no outline, soft drop, scales on press), 'plain' =
// the Hearth themes, which keep their small switch.
import { GRAPHITE_COLORS } from './graphite-theme';
import { POP_INK, VAPOR } from './pop-theme';
import { popDropShadow } from './pop-sticker';
import type { ThemeKit } from './theme-kit';

/** Sizes in px. The knob overhangs the thin track; `travel` is how far it slides when on. */
export const SWITCH_KNOB = {
  track: { width: 60, height: 20, border: 2.5 },
  knob: { size: 30, border: 2.5, top: -7.5, left: -5, travel: 35 },
  /** The track's distance from the left of the switch's own box. */
  margin: 6,
  /** The switch's own box: room for the overhanging knob, its drop and the sink, so a parent that clips never cuts them. The track sits centred top to bottom. */
  box: { width: 76, height: 36 },
  /** The tick and the dash on the knob: an 18 px box of a 24 px drawing. */
  glyph: { size: 18, stroke: 3.4, viewBox: 24, on: 'M5 12.5l4.5 4.5L19 7.5', off: 'M7 12h10' },
  /** Hard look: how far the switch sinks onto its drop while pressed. */
  pressPx: 2,
  /** Soft look: the scale while pressed. */
  pressScale: 0.96,
  /** The press goes down this fast (ease-out); it comes back up on POP_PRESS.up. */
  downMs: 90,
  /** The track's fill change, and the glyph cross-fade. */
  fillMs: 160,
  glyphMs: 120,
} as const;

/** A drop: a hard one ([right, down] in px and a colour, as POP_DROPS) or a soft CSS shadow. */
export type SwitchDrop = { offset: readonly [number, number]; color: string } | { soft: string };

/** What one switch state draws. */
export interface SwitchStateLook {
  track: string;
  outline: string;
  trackDrop: SwitchDrop;
  knob: string;
  knobOutline: string;
  knobDrop: SwitchDrop;
  glyph: string;
}

/** A drop as a CSS box-shadow value. */
export function switchDropCss(drop: SwitchDrop): string {
  return 'soft' in drop ? drop.soft : popDropShadow(drop.offset, drop.color);
}

export interface SwitchLook {
  kind: 'hard' | 'soft';
  /** 'sink' moves the switch onto its drop; 'scale' shrinks it a little. */
  press: 'sink' | 'scale';
  off: SwitchStateLook;
  on: SwitchStateLook;
}

const drop = (x: number, y: number, color: string): SwitchDrop => ({ offset: [x, y], color });
const GRAPHITE_TRACK = 'inset 0 0 0 1px rgba(255,255,255,0.07), inset 0 1px 2px rgba(0,0,0,0.6)';
const GRAPHITE_KNOB = '0 1px 1px rgba(0,0,0,0.7), 0 3px 8px rgba(0,0,0,0.5)';

/**
 * The switch for a theme kit, or null for the Hearth switch. `accent` is the
 * screen's Pop accent by day (popPage(hue).accent, lime on Settings): the
 * pick was "on is the same colour as the picked chip nearby". At night Vapor
 * is lemon with a pink drop, and Graphite its own accent.
 */
export function switchLook(kit: Pick<ThemeKit, 'sticker'>, night: boolean, accent: string): SwitchLook | null {
  if (kit.sticker === 'soft') {
    const state = (track: string): SwitchStateLook => ({
      track,
      outline: 'transparent',
      trackDrop: { soft: GRAPHITE_TRACK },
      knob: GRAPHITE_COLORS.text,
      knobOutline: 'transparent',
      knobDrop: { soft: GRAPHITE_KNOB },
      glyph: GRAPHITE_COLORS.surface,
    });
    return { kind: 'soft', press: 'scale', off: state(GRAPHITE_COLORS.raised), on: state(GRAPHITE_COLORS.accent) };
  }
  if (kit.sticker !== 'hard') return null;
  if (night) {
    const knob = { knob: '#FFFFFF', knobOutline: VAPOR.ink, knobDrop: drop(2, 2, VAPOR.ink), glyph: POP_INK };
    return {
      kind: 'hard',
      press: 'sink',
      off: { track: VAPOR.ground, outline: VAPOR.lavender, trackDrop: drop(3, 3, VAPOR.lavender), ...knob },
      on: { track: VAPOR.lemon, outline: VAPOR.ink, trackDrop: drop(3, 3, VAPOR.pink), ...knob },
    };
  }
  const base = { outline: POP_INK, trackDrop: drop(2, 2, POP_INK), knob: '#FFFFFF', knobOutline: POP_INK, knobDrop: drop(2.5, 2.5, POP_INK), glyph: POP_INK };
  return { kind: 'hard', press: 'sink', off: { ...base, track: '#FFFFFF' }, on: { ...base, track: accent } };
}

/** How far the hard look sinks: onto the track's drop. */
export function switchSink(look: SwitchLook, night: boolean): number {
  return look.kind === 'hard' && night ? 3 : SWITCH_KNOB.pressPx;
}
