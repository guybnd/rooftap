// The theme kit: which variant of each shared part a theme wears. A shared
// part (Sticker, the press, the section glow, the Now card, the tab bar)
// reads `themeKit(themeId)` and draws its variant, instead of asking
// `isPopTheme` or naming a theme. A new theme is then its tokens
// (theme-colors.ts), its values file (pop-sticker.ts, graphite-theme.ts) and
// one row here (Guy, Dec 8 2026: "a new theme our design takes one day").
//
// The soft drops sit beside Pop's hard ones (POP_DROPS in pop-sticker.ts).
import type { ThemeId } from './theme-colors';
import { GRAPHITE_SHADOWS, GRAPHITE_VARIANTS } from './graphite-theme';
import type { PopDropSize } from './pop-sticker';
import { isGraphiteTheme, isPopTheme, isSketchTheme, isStillTheme } from './theme-preference';

export interface ThemeKit {
  /**
   * How a raised part (a sticker, a card, a button) is drawn. 'hard' = Pop:
   * an ink outline and a hard offset drop (POP_DROPS). 'soft' = Graphite:
   * no outline, a light line on top and a soft drop (SOFT_DROPS). 'plain' =
   * the Hearth themes, whose parts draw their own card shadow.
   */
  sticker: 'hard' | 'soft' | 'plain';
  /**
   * What a press does. 'sink' = Pop: the sticker sinks onto its drop
   * (POP_PRESS). 'lean' = Graphite: the card scales down and leans toward
   * the finger (GRAPHITE_MOTION.press). 'plain' = the Hearth press.
   */
  press: 'sink' | 'lean' | 'plain';
  /**
   * The section colour. 'page' = the glow at the top of a page (Hearth).
   * 'edge' = Graphite's edge light on each card. 'none' = no glow.
   */
  glow: 'page' | 'edge' | 'none';
  /** The Now card: Pop's 'stack', Graphite's 'deck', or the Hearth 'card'. */
  now: 'stack' | 'deck' | 'card';
  /** The tab bar: Pop's 'sticker' bar, Graphite's 'floating' bar, or the Hearth 'bar'. */
  tabbar: 'sticker' | 'floating' | 'bar';
}

const HEARTH: ThemeKit = { sticker: 'plain', press: 'plain', glow: 'page', now: 'card', tabbar: 'bar' };
/** E-ink and Marker sketch: Hearth parts with no section glow. */
const NO_GLOW: ThemeKit = { ...HEARTH, glow: 'none' };
const POP: ThemeKit = { sticker: 'hard', press: 'sink', glow: 'none', now: 'stack', tabbar: 'sticker' };
const GRAPHITE: ThemeKit = {
  sticker: 'soft',
  press: GRAPHITE_VARIANTS.press === 'tilt' ? 'lean' : 'plain',
  glow: 'edge',
  now: GRAPHITE_VARIANTS.now,
  tabbar: GRAPHITE_VARIANTS.tabbar,
};

/** The kit a theme wears. */
export function themeKit(themeId: ThemeId): ThemeKit {
  if (isPopTheme(themeId)) return POP;
  if (isGraphiteTheme(themeId)) return GRAPHITE;
  if (isStillTheme(themeId) || isSketchTheme(themeId)) return NO_GLOW;
  return HEARTH;
}

/**
 * Soft drops, by the same names as POP_DROPS so a part asks for one size and
 * each kit draws it. Graphite's mock has one resting shadow for every card
 * and row, so every size is that shadow; `lift` is a card picked up and
 * `pressed` a card held down. Shadows never animate: a press cross-fades
 * one layer's opacity.
 */
export const SOFT_DROPS: Record<PopDropSize | 'lift' | 'pressed', string> = {
  s: GRAPHITE_SHADOWS.rest,
  m: GRAPHITE_SHADOWS.rest,
  l: GRAPHITE_SHADOWS.rest,
  xl: GRAPHITE_SHADOWS.rest,
  xxl: GRAPHITE_SHADOWS.rest,
  lift: GRAPHITE_SHADOWS.lift,
  pressed: GRAPHITE_SHADOWS.pressed,
};

/** A soft drop as a `boxShadow` value, or 'none'. An explicit [right, down] pair has no soft twin: it takes `m`. */
export function softDropShadow(drop: PopDropSize | readonly [number, number] | 'none' | 'lift' | 'pressed'): string {
  if (drop === 'none') return 'none';
  return typeof drop === 'string' ? SOFT_DROPS[drop] : SOFT_DROPS.m;
}

/** The soft drops as CSS custom properties for the web: `--soft-drop-m: ...`. */
export function softDropCssVars(): string {
  return (Object.keys(SOFT_DROPS) as (keyof typeof SOFT_DROPS)[]).map((k) => `--soft-drop-${k}:${SOFT_DROPS[k]}`).join(';');
}
