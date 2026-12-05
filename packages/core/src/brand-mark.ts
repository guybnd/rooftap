// The Rooftap mark, "Chunky roof" (Guy's pick, Dec 5 2026): a thick roof
// and its tap dot. Both apps draw it from here, on one 1024 square.
//
// ROOFTAP_MARK is the one-colour mark: the + (roof) button wears it white
// with a hard ink drop (ROOFTAP_MARK_DROP), and glyphs wear it in
// currentColor. ROOFTAP_CHUNKY is the full-colour mark of the app icon: a
// coral roof outlined in ink over a hard ink shadow, an ink dot with a lime
// centre, on a yellow tile. The launcher icons are assets drawn from the
// same shapes (apps/mobile/assets/images/brand/).
export const ROOFTAP_MARK = {
  viewBox: '192 262 640 640',
  roof: 'M276 614 L512 379 L748 614',
  roofStroke: 154,
  dot: { cx: 512, cy: 778, r: 77 },
} as const;

/** The hard ink drop under the roof button's white mark, in ROOFTAP_MARK units. */
export const ROOFTAP_MARK_DROP = { dx: 31, dy: 41 } as const;

/** Ink: outlines and hard shadows (Pop's ink). */
export const ROOFTAP_INK = '#161616';

export const ROOFTAP_CHUNKY = {
  viewBox: '96 200 832 832',
  roof: 'M246 614 L512 348 L778 614',
  /** The ink outline under the roof, and the coral roof inside it. */
  outline: 276,
  fill: 164,
  dot: { cx: 512, cy: 809, r: 118 },
  /** The lime centre of the dot. */
  eye: 67,
  shadow: { dx: 41, dy: 51 },
  roofColor: '#FF5A6E',
  dotColor: '#C4F030',
} as const;

/**
 * The colours the app used to run through its roof, left to right: coral,
 * sun, mint, sky, lilac, rose. The mark no longer wears them; the
 * Assistant's living edge and the first-run glow still do.
 */
export const ROOFTAP_SPECTRUM = ['#FF7A5C', '#FFC93D', '#5FE0B0', '#7CB8FF', '#9C8BFF', '#FF7AB8'] as const;

/** The app icon's yellow tile, the ground the Chunky roof sits on. */
export const ROOFTAP_TILE = '#F5EE22';

/**
 * A module helper's mark ("Under the roof"): the spectrum roof over the
 * helper's own module icon, in its module's colour, with no tile. On a
 * 0 to 100 square; `icon` is where the module icon sits, as shares of it.
 */
export const HELPER_MARK = {
  viewBox: '0 0 100 100',
  roof: 'M14 50 L50 18 L86 50',
  roofStroke: 11,
  roofX: [14, 86],
  icon: { x: 0.3, y: 0.48, size: 0.4 },
} as const;

/**
 * The spectrum ring around the Assistant's chat (Hearth §13, "Living edge"):
 * one full turn of its colours takes this long. It eases from one pace to the
 * next, and reduced motion holds it still.
 */
export const ASSISTANT_EDGE_TURN_MS = { rest: 14_000, listening: 5_000, thinking: 1_400 } as const;
export type AssistantEdgePace = keyof typeof ASSISTANT_EDGE_TURN_MS;

/** The ring's width at each pace, in px: thicker while Rooftap works. */
export const ASSISTANT_EDGE_WIDTH = { rest: 1.5, listening: 2.5, thinking: 3.5 } as const;

/** While Rooftap works the ring's width wobbles by this much either way, once per period, so it reads as busy. */
export const ASSISTANT_EDGE_WOBBLE = { px: 1.25, periodMs: 700 } as const;

/** How long the edge takes to ease from one pace to the next. */
export const ASSISTANT_EDGE_EASE_MS = 600;

/**
 * `count` colours stepping evenly round the spectrum and back to its start,
 * for drawing the edge as a ring of wedges where no conic gradient exists.
 */
export function spectrumRing(count: number): string[] {
  const stops = ROOFTAP_SPECTRUM.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  return Array.from({ length: count }, (_, k) => {
    const t = (k / count) * stops.length;
    const a = stops[Math.floor(t) % stops.length];
    const b = stops[(Math.floor(t) + 1) % stops.length];
    const f = t - Math.floor(t);
    return `#${a.map((v, j) => Math.round(v + (b[j] - v) * f).toString(16).padStart(2, '0')).join('')}`;
  });
}
