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
import { SWIPE_INTENT } from './swipe-intent';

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

/**
 * The ground's light: a faint white ellipse whose centre sits above the top
 * of the page (the mock's `.ground` radial layer). Radii and centre in px,
 * `alpha` the white at the centre, gone by `stop` of the radius.
 */
export const GRAPHITE_GROUND_LIGHT = { rx: 520, ry: 320, cy: -60, alpha: 0.055, stop: 0.7 } as const;

/** A ground light as a CSS radial gradient. */
export function groundLightCss(light: { rx: number; ry: number; cy: number; alpha: number; stop: number }): string {
  return `radial-gradient(${light.rx}px ${light.ry}px at 50% ${light.cy}px, rgba(255,255,255,${light.alpha}), transparent ${light.stop * 100}%)`;
}

/**
 * The fills of a raised face and of the ground, as CSS linear gradients (the
 * web reads them as they are; the phone through `experimental_backgroundImage`).
 * `face`: a card, tile or row lit from above, `surfaceTop` to `surface`.
 * `ground`: `groundTop` falling to `ground` by 340 px, under the light.
 */
export const GRAPHITE_FILLS = {
  face: `linear-gradient(180deg, ${GRAPHITE_COLORS.surfaceTop}, ${GRAPHITE_COLORS.surface})`,
  ground: `linear-gradient(180deg, ${GRAPHITE_COLORS.groundTop} 0px, ${GRAPHITE_COLORS.ground} 340px)`,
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

/**
 * The head of Home (mock phone.css .hn, .segs, .wx, .chip): the big number
 * with its label beside it, the segments under it, the weather pill and the
 * people chips. Sizes in px; letter spacing in em.
 */
export const GRAPHITE_HEAD = {
  number: { size: GRAPHITE_TYPE.hero[0], weight: '600', tracking: GRAPHITE_TYPE.hero[2], lineHeight: Math.round(GRAPHITE_TYPE.hero[0] * 0.92) },
  /** The label beside the number, its caption under it, and the gap to the number. */
  label: { size: 22, weight: '600', tracking: -0.02, lineHeight: 24, caption: 14, gap: 14, lift: 16 },
  /** One segment per item: the track is raised and sunk in, the done ones the accent. */
  segments: { max: 12, gap: 5, height: 6, radius: 3, top: 14, track: GRAPHITE_COLORS.raised, inset: 'inset 0px 1px 1px rgba(0, 0, 0, 0.5)', pulseMs: 1800, pulse: { low: 0.08, high: 0.42 } },
  /** `waitWidth`: the empty pill that keeps the weather's place while it loads, so it rises with the page (HOUP-764). */
  weather: { height: 38, padLeft: 11, padRight: 13, gap: 7, icon: 19, temp: 15, headline: 13, waitWidth: 116 },
  chip: { height: 32, padLeft: 5, padRight: 12, gap: 7, avatar: 22, text: 13.5, rowGap: 8, top: 16 },
  /** A face with no photo: a circle in the person's colour, dark initial at half its size (mock .ini). */
  avatar: { text: 0.5, weight: '700', ink: '#0B0B0C' },
} as const;

/**
 * A group of rows as one raised card with its head inside (round 3 pick
 * "pages B", aisle cards): the mock's .gcard, .ga, .gi and divider values.
 * A flattened list draws it slice by slice: the head is the top slice, the
 * add row the bottom one. `ring` and `drop` split the rest shadow so the
 * slices join without a seam: the ring and top light on the top slice, the
 * outer drop on the bottom one.
 */
export const GRAPHITE_GROUP = {
  radius: GRAPHITE_RADIUS.card,
  gapTop: 12,
  head: { top: 14, x: 16, bottom: 6, icon: 16, gap: 8 },
  row: { x: 16, minHeight: 54, gap: 13 },
  divider: { left: 53, right: 14, color: GRAPHITE_COLORS.hairline },
  tick: 26,
  ring: 'rgba(255,255,255,0.045)',
  // Each slice below the head paints its fill as an image, as the head does:
  // with a plain fill Android drew the fill half a pixel inside the
  // see-through ring, so the card edge stepped in under the head and the
  // ring doubled in the row where two slices meet.
  fill: `linear-gradient(${GRAPHITE_COLORS.surface}, ${GRAPHITE_COLORS.surface})`,
  topLight: 'inset 0 1px 0 rgba(255,255,255,0.11)',
  drop: '0 1px 1px rgba(0,0,0,0.7), 0 3px 8px rgba(0,0,0,0.5)',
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

/**
 * Round 3 pick "done B, green flare" (mock moves.js S.done.B): ticking a row
 * grows a flare from the tick (a 60 px circle of the done colour, 35% at 55%
 * of its radius, clear at the edge) to 9x on the check spring while its
 * opacity rises to .45 over the first quarter of 520 ms and falls to 0 (linear).
 * The tick's done face (the done colour, a dark check) pops from .3 on the check spring, the strike draws in 260 ms (ease
 * out), the row sinks 2 px and to .985 with its text to .55 over 300 ms (ease
 * out), and the row leaves 700 ms after the tick.
 */
export const GRAPHITE_DONE = {
  flare: { size: 60, scale: 9, peak: 0.45, peakAt: 0.25, fadeMs: 520, mid: 0.35, midAt: 0.55 },
  checkFrom: 0.3,
  /** The tick's done face (mock .tick .ok): the done colour with a dark check at half the tick's size. */
  ok: { ink: '#07140C', icon: 0.5 },
  strikeMs: 260,
  sink: { y: 2, scale: 0.985, textTo: 0.55, ms: 300 },
  leaveAfterMs: 700,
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

/**
 * The weather filling its waiting pill (HOUP-764). The mock never waits for
 * the weather, so this is the one move it did not draw: the pill grows from
 * `GRAPHITE_HEAD.weather.waitWidth` to the forecast's width on the number
 * spring, and the forecast fades in over `fadeMs` after `fadeDelayMs`.
 */
export const GRAPHITE_WEATHER_FILL = {
  spring: GRAPHITE_MOTION.number,
  fadeMs: 200,
  fadeDelayMs: 80,
} as const;

/**
 * Round 3's picked hold, "lift + tray" (mock moves.js MOVE_SPEC.hold.A and
 * holdA). After `holdMs` the row lifts (a copy over a black dim at `dim`,
 * scale `lift.scale`, `lift.y` px up, on GRAPHITE_ALIVE.open) and its edge
 * light fades in over `glowMs` (the mock's tween; its spec line says 450, the
 * move it plays is 900). Round buttons rise under it (above it when there is
 * no room: `roomPx` above the screen's foot), `tray.stagger` ms apart, from
 * `tray.from`. Closing runs the buttons back `closeStagger` ms apart on
 * `closeButtons`, and the lift on `closeLift`. A tap on the dim within
 * `tapGuardMs` of the lift is ignored.
 */
export const GRAPHITE_HOLD = {
  holdMs: 420,
  lift: { scale: 1.03, y: -4, spring: s(0.45, 0.8) },
  dim: 0.55,
  glowMs: 900,
  tray: { size: 56, gap: 14, below: 12, stagger: 28, from: { y: 14, scale: 0.6 }, labelGap: 6, label: 12, icon: 23, roomPx: 110, aboveExtra: 22, belowExtra: 30, drop: '0 10px 22px -8px rgba(0,0,0,0.8)' },
  closeStagger: 14,
  closeButtons: s(0.25, 1),
  closeLift: s(0.28, 1),
  /** The close looks settled by now (the lift is within a tenth of a px, the last button is down): the row shows and its move goes. */
  settleMs: 280,
  tapGuardMs: 450,
  /** The lifted row's corners (mock --r-row). */
  radius: GRAPHITE_RADIUS.row,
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
  /**
   * The corner light: an ellipse `rx` by `ry` (cornerSizePx and 0.75 of it)
   * centred `x`, `y` in from the card's top left corner, the hue at `alpha`
   * (`corner`) at the centre, gone by `stop` of the radius.
   */
  ellipse: { x: 34, y: 30, rx: 170, ry: 127.5, alpha: 0.3, stop: 0.72 },
  /** The lit rim: a 1 px line along the top from `left` px to `rightPct` short of the right edge, the full hue at `peak` of its length. */
  line: { left: 16, rightPct: 0.35, peak: 0.3, opacity: 0.9 },
  /** The light comes on `igniteMs` after the page arrives and fades in over `fadeMs` on this curve. */
  fadeMs: 900,
  fadeEase: [0.19, 1, 0.22, 1],
  /** The Now card's light breathes down to `breatheLow` and back over `breatheMs`, easing in and out. */
  breatheLow: 0.55,
  /**
   * A section tile wears its own hue as a ring and a glow under it: a row's
   * tile (`tick`) and the Now card's (`art`). `ring` and `alpha` are the hue's strength.
   */
  tile: {
    tick: { ring: 0.24, y: 6, blur: 16, spread: -6, alpha: 0.6 },
    art: { ring: 0.26, y: 8, blur: 20, spread: -6, alpha: 0.6 },
  },
} as const;

/**
 * Round 3 pick "page B, rise and fade" (mock moves.js S.page.B): on a tab
 * change the page you leave fades out over `outMs` on `outEase`. Then the
 * page you land on builds itself up the way Home does on arrival
 * (GRAPHITE_MOTION.arrive): each part on screen, `staggerMs` after the one
 * above it, rises `y` px into place from `scale`, its opacity 1.2 times the
 * spring's progress. Its edge light goes dark and ignites again
 * (GRAPHITE_GLOW.igniteMs, fadeMs). A part's spring is followed for
 * `settleMs`: past that it is at rest.
 */
export const GRAPHITE_PAGE = {
  outMs: 120,
  outEase: [0.16, 1, 0.3, 1],
  arrive: GRAPHITE_MOTION.arrive,
  /** The part's opacity is this times the spring's progress, up to 1. */
  fadeGain: 1.2,
  settleMs: 1000,
} as const;

/** A hex colour (#rrggbb) at an opacity, as #rrggbbaa. */
export function hexAlpha(hex: string, alpha: number): string {
  const a = Math.round(Math.max(0, Math.min(1, alpha)) * 255).toString(16).padStart(2, '0');
  return `${hex.slice(0, 7)}${a}`;
}

/** A section tile's ring and glow under the edge light, as a `boxShadow`. */
export function edgeTileShadow(hue: string, kind: keyof typeof GRAPHITE_GLOW.tile): string {
  const t = GRAPHITE_GLOW.tile[kind];
  return `0 0 0 1px ${hexAlpha(hue, t.ring)}, 0 ${t.y}px ${t.blur}px ${t.spread}px ${hexAlpha(hue, t.alpha)}`;
}

/** The lit rim's gradient for a hue. */
export function edgeLineCss(hue: string): string {
  return `linear-gradient(90deg, transparent, ${hue} ${GRAPHITE_GLOW.line.peak * 100}%, transparent)`;
}

/** The corner light as a CSS radial gradient (the web; the phone draws the same ellipse in SVG). */
export function edgeCornerCss(hue: string): string {
  const e = GRAPHITE_GLOW.ellipse;
  return `radial-gradient(${e.rx}px ${e.ry}px at ${e.x}px ${e.y}px, ${hexAlpha(hue, e.alpha)}, transparent ${e.stop * 100}%)`;
}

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

/**
 * Graphite's Now deck (mock phone.js layDeck / advanceNow / wireSwipe and
 * phone.css `.deck`, `.now`). The next cards peek under the top one, each
 * `GRAPHITE_MOTION.deck.gap` px lower and scaled to `deck.back` from its top
 * centre, under a ground-coloured shade of `shadeStep` per step. A step
 * forward springs every card on `deck.spring`; the card that comes in at the
 * back starts from `enter`. A sideways swipe on the top card (past `startPx`)
 * leans it `rotatePerPx` deg per px; past `goPx` or faster than `goPxS` it
 * flies `flyPx` out on `fly` at the finger's speed, else it springs back on
 * `GRAPHITE_MOTION.release`. A finished card flings up `finish.y` px to
 * `finish.scale`, fading at `finish.fade` x its progress, on `finish.spring`.
 */
export const GRAPHITE_DECK = {
  ...GRAPHITE_MOTION.deck,
  shown: 3,
  shadeStep: 0.12,
  enter: { scale: 0.88 * 0.96, y: 2 * 20 + 8, shade: 1 },
  /** Room under the last card for its shadow (the mock's 198 px box for a 166 px card, past the cards' 186). */
  roomPx: 12,
  startPx: 10,
  rotatePerPx: 0.03,
  goPx: 110,
  goPxS: 700,
  flyPx: 460,
  fly: s(0.35, 1),
  release: GRAPHITE_MOTION.release,
  finish: { y: -60, scale: 1.04, fade: 1.4, spring: s(0.4, 1) },
} as const;

/** Where a deck card sits `step` places down (0 = top, 3 = coming in at the back): scale, y and shade. */
export function graphiteDeckPlace(step: number): { scale: number; y: number; shade: number } {
  'worklet';
  const D = GRAPHITE_DECK;
  const at = Math.max(0, Math.min(3, step));
  const pts = [
    { scale: 1, y: 0, shade: 0 },
    { scale: D.back[0], y: D.gap, shade: D.shadeStep },
    { scale: D.back[1], y: 2 * D.gap, shade: 2 * D.shadeStep },
    D.enter,
  ];
  const i = Math.min(2, Math.floor(at));
  const f = at - i;
  const a = pts[i];
  const b = pts[i + 1];
  return { scale: a.scale + (b.scale - a.scale) * f, y: a.y + (b.y - a.y) * f, shade: a.shade + (b.shade - a.shade) * f };
}

/**
 * Round 3's picked swipe, "lit well" (mock moves.js MOVE_SPEC.swipe.A and
 * moves.css `.u-A`). The row slides over a dark sunk well (`well`); the
 * pulled side's icon (`icon.px`, `dim` colour) grows from `icon.from` to 1
 * with the pull and, past `threshold` px, takes the side's colour (done to
 * the right, the event hue to the left) with a glow (`glowBlur`,
 * `glowAlpha`) and hops from `icon.from` to 1 on GRAPHITE_ALIVE.hop; its
 * label (`label` px, 600) fades in over `labelFadeMs`. A light (`leak`) of
 * the colour follows the finger, as strong as the pull. Let go past the
 * line and the row flies `flyPastPx` past the row's width on `fly`, at the finger's speed;
 * otherwise it springs back on GRAPHITE_MOTION.release.
 */
export const GRAPHITE_SWIPE = {
  /** Every theme's line (the mock's was 96, with a flick shortcut below it: HOUP-1163). */
  threshold: SWIPE_INTENT.armPx,
  well: {
    fill: GRAPHITE_COLORS.ground,
    shadow: 'inset 0 2px 6px rgba(0,0,0,0.8), inset 0 0 0 1px rgba(255,255,255,0.04)',
    padX: 22,
    gap: 9,
    radius: GRAPHITE_RADIUS.row,
  },
  icon: { px: 22, from: 0.7, dim: GRAPHITE_COLORS.text3, glowBlur: 9, glowAlpha: 0.6, hop: GRAPHITE_ALIVE.hop },
  label: { px: 14, weight: '600', fadeMs: 150 },
  colors: { right: GRAPHITE_COLORS.done, left: GRAPHITE_HUES.event },
  leak: { widthPx: 220, outPx: 60, overPct: 30, alpha: 0.25 },
  fly: s(0.35, 1),
  flyPastPx: 20,
  back: GRAPHITE_MOTION.release,
} as const;

/** The well's light that follows the finger: a radial of the side's colour, gone at its edge. */
export function swipeLeakCss(color: string): string {
  return `radial-gradient(closest-side, ${hexAlpha(color, GRAPHITE_SWIPE.leak.alpha)}, transparent)`;
}

/**
 * The website's Graphite shadows (the Graphite site mock), beside the app's.
 * `color` is the section or accent colour the glow takes (a CSS colour or var).
 * The site's tokens (apps/web landing site-tokens.ts) read these; no shadow is
 * written there by hand.
 */
export const GRAPHITE_SITE_SHADOWS = {
  /** The main button: a light top line, a dark base and the accent glow under it. */
  button: (color: string) =>
    `inset 0 1px 0 rgba(255,255,255,0.25), 0 1px 1px rgba(0,0,0,0.7), 0 10px 26px -8px color-mix(in srgb, ${color} 55%, transparent)`,
  /** A sunk well (a switch track, a segmented control). */
  well: 'inset 0 1px 2px rgba(0,0,0,0.6), 0 0 0 1px rgba(255,255,255,0.06)',
  /** An app icon: a rim, the lift and the accent glow. */
  icon: (color: string) =>
    `0 0 0 1px rgba(255,255,255,0.1), ${GRAPHITE_SHADOWS.lift}, 0 0 40px -6px color-mix(in srgb, ${color} 45%, transparent)`,
  /** The ring round a feature's spot on a screen. */
  ringSpot: (color: string) => `0 0 0 2px ${color}, 0 0 26px 2px color-mix(in srgb, ${color} 60%, transparent)`,
  /** A phone frame's rim and top light (the lift and glow go under it). */
  phoneRim: '0 0 0 1px rgba(255,255,255,0.12), inset 0 1px 0 rgba(255,255,255,0.14)',
  /** A code block's hairline ring. */
  codeRing: `inset 0 0 0 1px ${GRAPHITE_COLORS.hairline}`,
  /** The glow under a marked title word. */
  markGlow: (color: string) => `0 0 36px color-mix(in srgb, ${color} 22%, transparent)`,
  /** The glow on the map's lit string (a CSS filter). */
  stringGlow: (color: string) => `drop-shadow(0 0 6px ${color})`,
  /** The section colour's glow under a device frame. */
  frameGlow: (color: string) => `0 0 90px -20px color-mix(in srgb, ${color} 55%, transparent)`,
} as const;
