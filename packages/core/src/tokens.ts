// Hearth design tokens (HOUP-67) — spacing, radius, type scale, motion, and
// the haptic vocabulary, plus the per-theme color values re-exported from
// theme-colors.ts (auto-extracted from apps/web/src/app/globals.css).
//
// `globals.css` stays authoritative for web rendering — nothing here changes
// how apps/web looks. This module exists so the future RN app (HOUP-68) has
// a single JS/TS source for the same design language, since RN can't read
// CSS custom properties. A parity test in apps/web asserts the theme color
// set below never silently drifts from globals.css.

export {
  THEME_COLOR_KEYS,
  THEME_IDS,
  THEME_TOKENS,
  type BodyTextureKind,
  type ThemeColorKey,
  type ThemeGlassTokens,
  type ThemeId,
  type ThemeMaterial,
  type ThemeTextureTokens,
  type ThemeTokens,
} from './theme-colors';

// ── Spacing (Hearth §"spacing rhythm") ───────────────────────────────────────
// Rooftap doesn't override Tailwind v4's default spacing scale (no
// `--spacing-*` custom properties in globals.css) — the 4px base unit below
// mirrors that default so a native scale can multiply from the same root.
export const SPACING_BASE_PX = 4;

/**
 * How many lines a row's title shows before it ends in "...". Guy's pick T2
 * (HOUP-924, Dec 14): two lines, so most titles read whole on the row and the
 * item sheet shows the rest. Phone ListItemTitle and web ListItemTitleText read it.
 */
export const LIST_TITLE_LINES = 2;

// ── Radius (Hearth §10, "themes own... radius") ──────────────────────────────
// Each theme's base `--radius` lives in theme-colors.ts (rem string, as
// authored in globals.css). The sm/md/lg/xl relationship mirrors the
// `@theme inline` block in globals.css (`--radius-sm: calc(var(--radius) - 4px)`,
// etc.) — assumes a 16px root font size, which this codebase never overrides.
const REM_PX = 16;

export interface RadiusScale {
  sm: number;
  md: number;
  lg: number;
  xl: number;
}

/** Derive the sm/md/lg/xl radius scale (in px) from a theme's base radius (rem string, e.g. "0.625rem"). */
export function deriveRadiusScale(baseRadiusRem: string): RadiusScale {
  const baseRem = parseFloat(baseRadiusRem);
  const basePx = baseRem * REM_PX;
  return {
    sm: basePx - 4,
    md: basePx - 2,
    lg: basePx,
    xl: basePx + 4,
  };
}

// ── Type scale (Hearth §5, T1-T4) ────────────────────────────────────────────
// Fixed across every theme and section — "themes are the variable, type is
// the constant" (T1). Sizes in px, weight as CSS font-weight, tracking in em.
export type TypeStep = 'hero' | 'heroSection' | 'display' | 'title' | 'body' | 'caption' | 'dataFragment' | 'microLabel';

export interface TypeStepSpec {
  sizePx: number;
  weight: number;
  trackingEm?: number;
  /** Geist Mono, for data fragments; uppercase micro labels also set this true. */
  mono?: boolean;
  uppercase?: boolean;
}

// Hearth v2 (Pulse): `hero` is the one huge number a surface leads with
// ("3 of 7 left today", "12 to buy") — H1's lede, never body copy, at most
// one per surface. Heading face at 800, tight tracking, tabular figures.
// Home leads with `hero`; a section screen leads with the smaller
// `heroSection`, which leaves room for a money value like "$2,340".
export const TYPE_SCALE: Record<TypeStep, TypeStepSpec> = {
  hero: { sizePx: 88, weight: 800, trackingEm: -0.045 },
  heroSection: { sizePx: 64, weight: 800, trackingEm: -0.04 },
  display: { sizePx: 24, weight: 700, trackingEm: -0.02 },
  title: { sizePx: 16, weight: 640 },
  body: { sizePx: 14, weight: 570 },
  caption: { sizePx: 12, weight: 500 },
  dataFragment: { sizePx: 12, weight: 570, mono: true },
  microLabel: { sizePx: 10.5, weight: 680, trackingEm: 0.1, uppercase: true },
};

// ── Motion (Hearth §8, MO) ────────────────────────────────────────────────────
// `transform`/`opacity` only; `prefers-reduced-motion` collapses every
// duration to 0ms (see globals.css's `--motion-*` block) — that collapse is
// a web/CSS-cascade concern, out of scope for this token module.
export type MotionToken = 'fast' | 'base' | 'slow' | 'exit' | 'settle';

export const MOTION_DURATIONS_MS: Record<MotionToken, number> = {
  fast: 150,
  base: 200,
  slow: 300,
  exit: 250,
  settle: 240,
};

export const MOTION_EASE = {
  out: 'cubic-bezier(0.16, 1, 0.3, 1)',
  /** Tab switches (page shift, pebble, glow): see `navEase`. */
  nav: 'cubic-bezier(0.33, 1, 0.68, 1)',
  in: 'ease-in',
} as const;

/**
 * Hearth §8.1 "Arrive": a page that lands after a tab switch fills in as a
 * cascade, its blocks fading and rising into place one after another from
 * the top. Web finds the blocks in the page; native's are its cards, list
 * groups and Hero ledes, in mount order.
 */
export const ARRIVE = {
  stepMs: 40,
  durationMs: 260,
  risePx: 10,
  /** Blocks past this many arrive together with the last staggered one. */
  maxSteps: 9,
  /** How long after a page mounts a newly mounted block still joins the cascade. */
  windowMs: 700,
} as const;

/** When the `index`th block of an arriving page starts, ms after it lands. */
export function arriveDelayMs(index: number): number {
  return Math.min(Math.max(index, 0), ARRIVE.maxSteps) * ARRIVE.stepMs;
}

/**
 * Hearth §8 "Pop out, pop in": a tapped suggestion chip swells to
 * `POP_OUT_SWELL` at fast (swift-out) and vanishes to `POP_OUT_SHRINK` at fast
 * (ease-in); the item is written once the chip has gone, so its row pops into
 * the list right after (from `POP_IN_FROM` past `POP_IN_PEAK` to rest, fast
 * then base, swift-out). An arrived row stays marked for `POP_IN_HOLD_MS`.
 */
export const POP_OUT_MS = MOTION_DURATIONS_MS.fast * 2;
export const POP_OUT_SWELL = 1.08;
export const POP_OUT_SHRINK = 0.6;
export const POP_IN_FROM = 0.94;
export const POP_IN_PEAK = 1.015;
export const POP_IN_HOLD_MS = 1000;

/**
 * A cubic-bezier easing (x1, y1, x2, y2) as a function of linear time (0 to
 * 1), for motion stepped frame by frame in JS or on the UI thread that has to
 * land in step with a CSS or native animation on the same curve. Solves the
 * bezier's x for `t`, then reads its y. Declared before the easings below:
 * worklet helpers must come before the worklets that call them.
 */
export function cubicBezierEase(x1: number, y1: number, x2: number, y2: number, t: number): number {
  'worklet';
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  // Polynomial form: x(s) = ((ax s + bx) s + cx) s, the same for y.
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  // Newton from s = t, falling back to bisection if the slope flattens.
  let s = t;
  for (let i = 0; i < 8; i++) {
    const err = ((ax * s + bx) * s + cx) * s - t;
    if (Math.abs(err) < 1e-6) return ((ay * s + by) * s + cy) * s;
    const slope = (3 * ax * s + 2 * bx) * s + cx;
    if (Math.abs(slope) < 1e-6) break;
    s -= err / slope;
  }
  let lo = 0;
  let hi = 1;
  s = t;
  for (let i = 0; i < 30; i++) {
    const err = ((ax * s + bx) * s + cx) * s - t;
    if (Math.abs(err) < 1e-6) break;
    if (err > 0) hi = s;
    else lo = s;
    s = (lo + hi) / 2;
  }
  return ((ay * s + by) * s + cy) * s;
}

/** `MOTION_EASE.out` (swift-out) as a function of linear time. */
export function motionEaseOut(t: number): number {
  'worklet';
  return cubicBezierEase(0.16, 1, 0.3, 1, t);
}

/**
 * Hearth §8.1 "Glide": the curve a tab switch moves on (the page shift, the
 * tab bar's pebble and the section glow, all on one clock). An ease-out
 * cubic: swift-out covered 69% of a 60%-wide shift in its first 50ms, up to
 * 125px a frame at 120Hz then a crawl, which read as a few big steps. This
 * one peaks near 60px a frame and still answers the tap at once.
 */
export const NAV_EASE_POINTS = [0.33, 1, 0.68, 1] as const;

/** `MOTION_EASE.nav` as a function of linear time. */
export function navEase(t: number): number {
  'worklet';
  return cubicBezierEase(0.33, 1, 0.68, 1, t);
}

// ── Haptic vocabulary (Hearth §9, HA) ────────────────────────────────────────
// Just the vocabulary (name -> vibration pattern in ms) — the actual
// `navigator.vibrate` call stays in apps/web/src/lib/haptics.ts (browser-only,
// Android-only; iOS Safari no-ops). RN's haptic engine (Expo Haptics or
// similar) maps its own feedback styles to these same named moments.
export type HapticPulse = 'select' | 'tick' | 'commit' | 'success' | 'warn' | 'error' | 'remove' | 'celebrate' | 'pop';

export const HAPTIC_PATTERNS_MS: Record<HapticPulse, number[]> = {
  select: [6],
  tick: [10],
  commit: [15],
  success: [12, 60, 12],
  warn: [10, 50, 10],
  error: [16, 40, 16, 40, 16],
  remove: [22],
  celebrate: [8, 60, 10, 60, 14, 90, 12, 60, 12],
  pop: [120, 50, 35],
};

// Effects: sequences that ride a gesture instead of answering one event.
/** Hold to edit: fill fractions where the charge buzzes (soft, then light), before commit() lands it. */
export const HOLD_CHARGE_STEPS = [0.4, 0.72] as const;
/** Slide to finish: fraction of the travel past which a release finishes the item. */
export const SLIDE_FINISH_AT = 0.82;
const ZIPPER_COUNT = 28;
const ZIPPER_LAST = 0.8;
/**
 * Slide to finish: track fractions that buzz on the way out (Guy: "super
 * granular, increasingly buzzy ... as if the slider physically resists me",
 * while the thumb still follows the finger exactly). 28 of them, gaps
 * shrinking evenly from ~4.9% of the track to ~0.8% near the end, so with the
 * pulses growing (`slideZipperPulseMs`) the zipper grinds up into one
 * continuous buzz at the threshold, then the finish pop.
 */
export const SLIDE_ZIPPER_STEPS: readonly number[] = (() => {
  const weights = Array.from({ length: ZIPPER_COUNT }, (_, i) => ZIPPER_COUNT + 4 - i * 1.0);
  const total = weights.reduce((a, b) => a + b, 0);
  let at = 0;
  return weights.map((w) => Number((at += (w / total) * ZIPPER_LAST).toFixed(4)));
})();

/** How hard zipper step `step` buzzes, 0..1; any step at or past the last (the threshold) is 1. */
export function slideZipperStrength(step: number): number {
  return Math.min(1, Math.max(0, step + 1) / SLIDE_ZIPPER_STEPS.length);
}

/** Pulse length (ms) for zipper step `step` at full motor strength: 6ms taps growing to 40ms buzzes. */
export function slideZipperPulseMs(step: number): number {
  return Math.round(6 + 34 * Math.pow(slideZipperStrength(step), 1.4));
}

/** Hold + to ask: how long the hold takes before the pop-up chat opens. */
export const ASK_HOLD_MS = 560;
/** Hold + to ask: a tap stays silent this long before the ramp starts. */
const ASK_HOLD_QUIET_MS = 140;
/**
 * Hold + to ask: when each step of the slide's zipper buzzes during the
 * hold (ms after touch down). The same ramp as slide to finish, squeezed
 * into the hold after a quiet start, so holding the + grinds up into the
 * pop that opens the chat.
 */
export function askHoldZipperMs(holdMs: number = ASK_HOLD_MS): number[] {
  const last = SLIDE_ZIPPER_STEPS[SLIDE_ZIPPER_STEPS.length - 1];
  const span = holdMs - ASK_HOLD_QUIET_MS;
  return SLIDE_ZIPPER_STEPS.map((at) => Math.round(ASK_HOLD_QUIET_MS + (at / last) * span * 0.94));
}

/** Celebrate: offsets (ms) of the rising roll (light, medium, heavy); success() lands after the last. */
export const CELEBRATE_ROLL_MS = [0, 70, 140, 230] as const;

/**
 * Which of `steps` a value moving from `prev` to `next` has just passed going
 * up (ascending indexes). Going down never fires: a retreating fill or thumb
 * is undoing, not arriving.
 */
export function stepsCrossed(steps: readonly number[], prev: number, next: number): number[] {
  if (next <= prev) return [];
  const crossed: number[] = [];
  steps.forEach((step, i) => {
    if (prev < step && next >= step) crossed.push(i);
  });
  return crossed;
}

/**
 * Hearth §8 "Ghost reply": while the assistant works, faint lines grow where
 * its answer will sit, one after another, as if it were being written. Each
 * line eases out towards its width (`GHOST_REPLY_LINES`, fractions of the
 * column) over `GHOST_REPLY_GROW_MS` and starts `GHOST_REPLY_STAGGER_MS`
 * after the one before, so a long wait still shows movement. The lines
 * shimmer like a skeleton (the sanctioned loop) until the reply replaces them.
 */
export const GHOST_REPLY_LINES = [0.92, 0.78, 0.54] as const;
export const GHOST_REPLY_STAGGER_MS = 1100;
export const GHOST_REPLY_GROW_MS = 2400;
