// The theme kit: which variant of each shared part a theme wears. A shared
// part (Sticker, the press, the section glow, the Now card, the tab bar)
// reads `themeKit(themeId)` and draws its variant, instead of asking
// `isPopTheme` or naming a theme. A new theme is then its tokens
// (theme-colors.ts), its values file (pop-sticker.ts, graphite-theme.ts) and
// one row here (Guy, Dec 8 2026: "a new theme our design takes one day").
//
// The soft drops sit beside Pop's hard ones (POP_DROPS in pop-sticker.ts).
import type { ThemeId } from './theme-colors';
import { GRAPHITE_FILLS, GRAPHITE_GROUND_LIGHT, GRAPHITE_SHADOWS, GRAPHITE_VARIANTS } from './graphite-theme';
import { POP_LOOKS, type PopLook } from './pop-look';
import type { PopDropSize } from './pop-sticker';

/** A lit ground: a linear fill and a light above the top (graphite-theme.ts GRAPHITE_GROUND_LIGHT). */
export interface KitGround {
  fill: string;
  light: { rx: number; ry: number; cy: number; alpha: number; stop: number } | null;
}

export interface ThemeKit {
  /**
   * How a raised part (a sticker, a card, a button) is drawn. 'hard' = Pop:
   * an ink outline and a hard offset drop (POP_DROPS). 'soft' = Graphite:
   * no outline, a light line on top and a soft drop (SOFT_DROPS). 'plain' =
   * the Hearth themes, whose parts draw their own card shadow.
   */
  sticker: 'hard' | 'soft' | 'plain';
  /**
   * A 'hard' kit's colours (pop-look.ts): every role its stickers, panels and
   * letters are painted in. Null for the other kits, which paint from their
   * theme tokens or their own values file.
   */
  look: PopLook | null;
  /**
   * What a press does. 'sink' = Pop: the sticker sinks onto its drop
   * (POP_PRESS). 'snap' = Marker sketch: the same sink, at once with no
   * spring, as its buttons always pressed. 'lean' = Graphite: the card scales down and leans toward
   * the finger (GRAPHITE_MOTION.press). 'plain' = the Hearth press.
   */
  press: 'sink' | 'snap' | 'lean' | 'plain';
  /**
   * The section colour. 'page' = the glow at the top of a page (Hearth).
   * 'edge' = Graphite's edge light on each card. 'none' = no glow.
   */
  glow: 'page' | 'edge' | 'none';
  /** The Now card: Pop's 'stack', Graphite's 'deck', or the Hearth 'card'. */
  now: 'stack' | 'deck' | 'card';
  /** The tab bar: Pop's 'sticker' bar, Graphite's 'floating' bar, or the Hearth 'bar'. */
  tabbar: 'sticker' | 'floating' | 'bar';
  /**
   * The fill of a raised face (a card, a tile, a row card) as a CSS
   * gradient, drawn over its background colour, or null for the flat
   * colour. Graphite: lit from above (GRAPHITE_FILLS.face).
   */
  face: string | null;
  /**
   * The ground's own light, or null for the flat background colour.
   * Graphite: a slow fall from `groundTop` to the ground colour (`fill`, a
   * CSS linear gradient) under a faint light above the top (`light`).
   */
  ground: KitGround | null;
  /**
   * The face for headings, the big number and times. 'theme' = the theme's
   * own heading and hero faces and Geist Mono for times. 'sans' = Geist for
   * all of them, weight 600, numbers tabular (Graphite).
   */
  type: 'theme' | 'sans';
  /**
   * The head of Home: the big number, its meter, the weather and the people.
   * 'pop' = Pop's count beside a side stack (weather sticker, tips). 'number'
   * = Graphite: the number with its label beside it, raised segments under
   * it, a raised weather pill and raised people chips (GRAPHITE_HEAD).
   * 'plain' = the Hearth head.
   */
  head: 'pop' | 'number' | 'plain';
  /**
   * How a list's groups are drawn. 'list' = a heading above each group's
   * frame. 'cards' = Graphite: each group is one raised card with its head
   * inside and its add row at the bottom (GRAPHITE_GROUP).
   */
  groups: 'list' | 'cards';
  /**
   * The done moment when a row is ticked. 'stamp' = a Done sticker slams onto
   * the row's end (DONE_STAMP). 'flare' = Graphite: a green flare grows from
   * the tick and fades, the check pops, the row sinks a little, and it leaves
   * sooner (GRAPHITE_DONE).
   */
  done: 'stamp' | 'flare';
  /**
   * A tab change. 'sweep' = Pop: the old page's stickers are swept off and
   * the new page's land one by one from the tap's side (POP_TABS). 'rise' =
   * Graphite: the old page fades out, the new page's parts rise into place
   * one by one and its edge light ignites (GRAPHITE_PAGE). 'shift' = the
   * navigator's own shift and fade.
   */
  page: 'sweep' | 'rise' | 'shift';
  /**
   * Holding a row. 'lift' = Pop: the row shakes, pops up and the move
   * stickers come out around it (pop-lift.tsx). 'tray' = Graphite: the row
   * lifts over a dim, its edge light ignites and a tray of round buttons
   * rises under it (GRAPHITE_HOLD). 'menu' = the long press opens what it
   * always did (the to-do sheet).
   */
  hold: 'lift' | 'tray' | 'menu';
  /**
   * Swiping a row. 'peel' = Pop: the sticker peels back from the pulled side
   * over a line of commands (peel-line.tsx). 'well' = Graphite: the row
   * slides over a dark sunk well whose icon lights past the line, and flies
   * out on a finish (GRAPHITE_SWIPE). 'plain' = the row slides over a tinted
   * block with the action's icon and label.
   */
  swipe: 'peel' | 'well' | 'plain';
}

const HEARTH: ThemeKit = { sticker: 'plain', look: null, press: 'plain', glow: 'page', now: 'card', tabbar: 'bar', face: null, ground: null, type: 'theme', head: 'plain', groups: 'list', done: 'stamp', page: 'shift', hold: 'menu', swipe: 'plain' };
/** E-ink and Marker sketch: Hearth parts with no section glow. */
const NO_GLOW: ThemeKit = { ...HEARTH, glow: 'none' };
/** Marker sketch: no glow; its stickers sink onto their drop through the shared press, at once (no spring). */
const MARKER: ThemeKit = { ...NO_GLOW, press: 'snap' };
const POP: Omit<ThemeKit, 'look'> = { sticker: 'hard', press: 'sink', glow: 'none', now: 'stack', tabbar: 'sticker', face: null, ground: null, type: 'theme', head: 'pop', groups: 'list', done: 'stamp', page: 'sweep', hold: 'lift', swipe: 'peel' };
const POP_DAY: ThemeKit = { ...POP, look: POP_LOOKS.day };
const POP_NIGHT: ThemeKit = { ...POP, look: POP_LOOKS.night };
const GRAPHITE: ThemeKit = {
  sticker: 'soft',
  look: null,
  press: GRAPHITE_VARIANTS.press === 'tilt' ? 'lean' : 'plain',
  glow: 'edge',
  now: GRAPHITE_VARIANTS.now,
  tabbar: GRAPHITE_VARIANTS.tabbar,
  face: GRAPHITE_FILLS.face,
  ground: { fill: GRAPHITE_FILLS.ground, light: GRAPHITE_GROUND_LIGHT },
  type: 'sans',
  head: GRAPHITE_VARIANTS.hero === 'number' ? 'number' : 'plain',
  groups: 'cards',
  done: 'flare',
  page: 'rise',
  hold: 'tray',
  swipe: 'well',
};

/** A hard-sticker theme's kit names its look; the web says on the page whether that look is light or dark (`data-look`), so its CSS never names a theme. */
export function themeLookScheme(themeId: ThemeId): 'light' | 'dark' | null {
  const { look } = themeKit(themeId);
  return look ? (look.dark ? 'dark' : 'light') : null;
}

/** One row per theme: the row is what makes a new theme draw like Pop, Graphite or Hearth. */
const KITS: Record<ThemeId, ThemeKit> = {
  'ember-night': HEARTH,
  'ember-day': HEARTH,
  'sorbet-day': HEARTH,
  'sorbet-night': HEARTH,
  'lavender-day': HEARTH,
  'lavender-night': HEARTH,
  'e-ink': NO_GLOW,
  'marker-day': MARKER,
  'marker-night': MARKER,
  'pop-day': POP_DAY,
  'pop-night': POP_NIGHT,
  graphite: GRAPHITE,
};

/** The kit a theme wears. */
export function themeKit(themeId: ThemeId): ThemeKit {
  return KITS[themeId];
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
