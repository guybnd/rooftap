// Graphite (Dec 2026, internally "Adult mode"): the night-only matte black
// theme. Guy picked take A "Graphite" with round 2's "Edge light" glow on the
// matte black pick page (Dec 8, 2026). Every value here is the mock's own
// (design/matte-black, src/themes.js entry A1). Port them as they are: do not
// retune a number to make a part "feel right".
//
// Springs use the same shape as Pop's (`response` in seconds, `damping`
// ratio), so `springPhysics` and `springCss` in pop-motion.ts turn them into
// Reanimated and CSS springs.
import type { PopSpring } from './pop-motion';

const s = (response: number, damping: number): PopSpring => ({ response, damping });

/** The mock's colours. THEME_TOKENS.graphite holds the same ones in oklch for the shared roles. */
export const GRAPHITE_COLORS = {
  ground: '#08080A',
  groundTop: '#111114',
  surface: '#1D1D21',
  surfaceTop: '#26262B',
  raised: '#2C2C32',
  edge: 'rgba(255,255,255,0.10)',
  hairline: 'rgba(255,255,255,0.07)',
  text: '#F4F4F5',
  text2: '#C2C2C8',
  text3: '#94949C',
  accent: '#FF7A59',
  onAccent: '#140805',
  done: '#5FD49A',
} as const;

/** Section hues as Graphite draws them (tiles at `GRAPHITE_TILE_ALPHA`, and the edge light). */
export const GRAPHITE_HUES = {
  task: '#A08CFF',
  event: '#5EA8FF',
  bins: '#3CCFB4',
  cover: '#FF7EB0',
  list: '#3CCFB4',
  groceries: '#59D98E',
  costs: '#F5C451',
  recipes: '#FF9F5A',
} as const;

export const GRAPHITE_TILE_ALPHA = 0.16;

/** Corner radii in px. */
export const GRAPHITE_RADIUS = { card: 24, row: 18, tile: 13, chip: 999, sheet: 30 } as const;

/**
 * Shadows. `rest` is a card at rest (a light line on top, a soft drop under),
 * `lift` a card picked up, `pressed` a card held down. A press never animates
 * a shadow: the part cross-fades one shadow layer's opacity.
 */
export const GRAPHITE_SHADOWS = {
  rest: 'inset 0 1px 0 rgba(255,255,255,0.11), inset 0 0 0 1px rgba(255,255,255,0.045), 0 1px 1px rgba(0,0,0,0.7), 0 3px 8px rgba(0,0,0,0.5)',
  lift: '0 14px 28px -10px rgba(0,0,0,0.85), 0 30px 60px -18px rgba(0,0,0,0.7)',
  pressed: 'inset 0 1px 0 rgba(255,255,255,0.04), 0 1px 1px rgba(0,0,0,0.6)',
} as const;

/** Type in px: [size, weight, letter spacing in em]. Font: Geist for words and numbers. */
export const GRAPHITE_TYPE = {
  font: 'Geist',
  hero: [112, 600, -0.055],
  title: [17, 600, -0.01],
  body: [15, 500, 0],
  meta: [13, 500, 0],
  label: [12, 600, 0.06],
} as const;

/** Which variant of each shared part Graphite wears (the theme kit reads these). */
export const GRAPHITE_VARIANTS = {
  hero: 'number',
  card: 'raised',
  now: 'deck',
  row: 'raised',
  tabbar: 'floating',
  press: 'tilt',
} as const;

/** The mock's moves. */
export const GRAPHITE_MOTION = {
  /** A press scales the card to 0.955 and leans it up to `tiltDeg` toward the finger. */
  press: { scale: 0.955, spring: s(0.24, 1), tiltDeg: 6 },
  release: s(0.5, 0.62),
  arrive: { staggerMs: 55, y: 34, scale: 0.94, spring: s(0.62, 0.74) },
  sheet: s(0.55, 0.8),
  check: s(0.38, 0.55),
  list: s(0.5, 0.8),
  knob: s(0.42, 0.7),
  number: s(0.45, 0.7),
  tab: s(0.45, 0.68),
  /** The Now deck: back cards at 0.94 and 0.88, 20 px apart. */
  deck: { spring: s(0.5, 0.78), back: [0.94, 0.88], gap: 20 },
  /** Rows rise from 0.94 over the first 180 px of scroll. */
  parallax: { from: 0.94, rows: 180 },
} as const;

/** Round 2's picked glow, "Edge light": the section hue lights the card's rim from one corner. */
export const GRAPHITE_GLOW = {
  mode: 'edge',
  /** How far the corner light reaches along the card. */
  corner: '30%',
  rim: 0.9,
  cornerSizePx: 170,
  breatheMs: 4200,
  igniteMs: 450,
} as const;

/** Each part's own move ("every component has unique animations"). */
export const GRAPHITE_ALIVE = {
  open: s(0.45, 0.8),
  spin: s(0.5, 0.6),
  filter: s(0.35, 1),
  flip: s(0.55, 0.78),
  ticker: s(0.4, 0.8),
  meter: s(0.6, 0.62),
  hop: s(0.32, 0.5),
  wave: s(0.4, 0.5),
  dim: 0.32,
  staggerMs: 28,
  tickerEveryMs: 3200,
  countMs: 900,
  ringMs: 620,
  weatherWidePx: 216,
  countdown: true,
  etaMs: 360000,
} as const;
