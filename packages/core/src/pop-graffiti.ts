// Pop graffiti (pick page "Texture and graffiti", graffiti A, Guy Dec 11):
// the website's margin doodles, drawn in the app behind each page, in that
// page's own colours. One source for the site and both apps: shapes and where
// they sit are data here; the web and phone layers only draw them.
import { POP_INK, popPage } from './pop-theme';
import type { SectionHue } from './section-hues';

/** Which colour a stroke or fill takes: the page colour, its accent, or ink. */
export type GraffitiRole = 'page' | 'accent' | 'ink';

/** One stroke (a path) or one dot (a circle) of a doodle, in a 210 x 250 box. */
export type GraffitiPart =
  | { d: string; stroke: GraffitiRole; width: number; opacity?: number }
  | { cx: number; cy: number; r: number; fill: GraffitiRole; stroke?: GraffitiRole; width?: number; opacity?: number };

/** The doodle box every shape is drawn in. */
export const POP_GRAFFITI_BOX = { w: 210, h: 250 } as const;

/** Left-margin shapes (the site's own, Dec 10). */
export const POP_GRAFFITI_LEFT: readonly (readonly GraffitiPart[])[] = [
  [
    { d: 'M20 150 L90 80 L160 150', stroke: 'page', width: 22 },
    { d: 'M24 158 L94 88 L164 158', stroke: 'ink', width: 3 },
    { cx: 92, cy: 196, r: 12, fill: 'accent', stroke: 'ink', width: 3 },
  ],
  [
    { d: 'M10 120 q30 -36 60 0 t60 0 t60 0', stroke: 'page', width: 9 },
    { d: 'M60 200 l22 22 M82 200 l-22 22', stroke: 'ink', width: 5 },
  ],
  [
    { d: 'M20 60 l130 -16 M14 82 l150 -18 M30 102 l100 -12', stroke: 'accent', width: 12, opacity: 0.85 },
    { cx: 60, cy: 190, r: 9, fill: 'page' },
    { cx: 90, cy: 214, r: 5, fill: 'ink' },
  ],
  [
    { d: 'M30 60 C 90 10, 160 30, 170 100', stroke: 'ink', width: 5 },
    { d: 'M152 84 L172 104 L184 78', stroke: 'ink', width: 5 },
    { cx: 50, cy: 180, r: 12, fill: 'accent', stroke: 'ink', width: 3 },
  ],
];

/** Right-margin shapes. */
export const POP_GRAFFITI_RIGHT: readonly (readonly GraffitiPart[])[] = [
  [
    { d: 'M40 70 l24 24 M64 70 l-24 24', stroke: 'page', width: 6 },
    { d: 'M20 230 L110 140 L200 230', stroke: 'accent', width: 34, opacity: 0.6 },
    { d: 'M24 236 L114 146 L204 236', stroke: 'ink', width: 3, opacity: 0.5 },
  ],
  [
    { cx: 120, cy: 60, r: 14, fill: 'accent', stroke: 'ink', width: 3 },
    { d: 'M30 190 l120 -16 M24 210 l140 -18', stroke: 'page', width: 11, opacity: 0.8 },
  ],
  [
    { d: 'M40 120 L110 50 L180 120', stroke: 'page', width: 20 },
    { d: 'M44 128 L114 58 L184 128', stroke: 'ink', width: 3 },
    { d: 'M60 210 q20 -24 40 0 t40 0', stroke: 'accent', width: 8 },
  ],
  [
    { d: 'M20 90 q30 -36 60 0 t60 0 t60 0', stroke: 'accent', width: 10, opacity: 0.85 },
    { d: 'M120 190 l22 22 M142 190 l-22 22', stroke: 'ink', width: 5 },
    { cx: 60, cy: 200, r: 8, fill: 'page' },
  ],
];

export type GraffitiSide = 'left' | 'right';

/** A doodle's shape: `side` picks the set, `shape` the index in it. */
export function popGraffitiShape(side: GraffitiSide, shape: number): readonly GraffitiPart[] {
  const set = side === 'left' ? POP_GRAFFITI_LEFT : POP_GRAFFITI_RIGHT;
  return set[((shape % set.length) + set.length) % set.length];
}

/** The three colours of a page's doodles. */
export interface GraffitiColors {
  page: string;
  accent: string;
  ink: string;
}

/** A page's doodle colours: its Pop page colour and accent, and ink. A module's own colour works too. */
export function popGraffitiColors(hue: SectionHue): GraffitiColors {
  const p = popPage(hue);
  return { page: p.page, accent: p.accent, ink: POP_INK };
}

/** One placed doodle, in page pixels from the page's top left. */
export interface GraffitiPlacement {
  side: GraffitiSide;
  shape: number;
  x: number;
  y: number;
  /** Width in px; height is width * 250 / 210. */
  size: number;
  /** Tilt in degrees. */
  rot: number;
}

/** A header set, x measured from the left edge (`l`) or the right edge (`r`), as in the mock. */
type HeaderSpot = { edge: 'l' | 'r'; x: number; y: number; size: number; side: GraffitiSide; shape: number; rot: number };

/**
 * The header doodles per page (the mock's own spots, Dec 11). Pages not listed
 * take `home`'s. Edge `r` means x counts back from the page's right edge.
 */
export const POP_GRAFFITI_HEADERS: Record<string, readonly HeaderSpot[]> = {
  home: [
    { edge: 'r', x: 262, y: -62, size: 150, side: 'right', shape: 2, rot: 4 },
    { edge: 'l', x: -46, y: 200, size: 120, side: 'left', shape: 1, rot: -8 },
    { edge: 'r', x: 112, y: 92, size: 120, side: 'right', shape: 1, rot: 10 },
  ],
  groceries: [
    { edge: 'r', x: 242, y: -70, size: 140, side: 'right', shape: 3, rot: 0 },
    { edge: 'l', x: -40, y: 250, size: 110, side: 'left', shape: 3, rot: -8 },
  ],
};

/** Below the header: one doodle every this many px, starting here. */
export const POP_GRAFFITI_GAP = { first: 620, firstWide: 160, wideFrom: 600, every: 560, size: 130, rightInset: 70, leftOut: -80, rotRight: 8, rotLeft: -6 } as const;

/**
 * Where a page's doodles go: on a phone-wide page its header set, then one
 * every 560 px down the page, sides alternating, peeking in from the edges. A
 * page wider than 600 px skips the header set and starts the edge doodles high. `seed` is the page's
 * place in the app (Home 0), so neighbours start on different sides.
 */
export function popGraffitiPlacements(page: string, width: number, height: number, seed = 0): GraffitiPlacement[] {
  const g = POP_GRAFFITI_GAP;
  // The header spots are a phone layout (the mock); a wide page keeps only the edge doodles.
  const wide = width > g.wideFrom;
  const spots = wide ? [] : (POP_GRAFFITI_HEADERS[page] ?? POP_GRAFFITI_HEADERS.home);
  const out: GraffitiPlacement[] = spots.map((s) => ({
    side: s.side,
    shape: s.shape,
    x: s.edge === 'r' ? width - s.x : s.x,
    y: s.y,
    size: s.size,
    rot: s.rot,
  }));
  for (let k = 0, y = wide ? g.firstWide : g.first; y < height; k++, y += g.every) {
    const right = (seed + k) % 2 === 1;
    out.push({
      side: right ? 'right' : 'left',
      shape: (seed + k + 2) % 4,
      x: right ? width - g.rightInset : g.leftOut,
      y,
      size: g.size,
      rot: right ? g.rotRight : g.rotLeft,
    });
  }
  return out;
}

/** The doodles in the order they draw in on a page switch: top first (POP_GRAFFITI_IN). */
export function popGraffitiByTop(spots: readonly GraffitiPlacement[]): GraffitiPlacement[] {
  return [...spots].sort((a, b) => a.y - b.y);
}

/** Themes that draw graffiti. Pop by day only for now; Vapor waits for a night mock. */
export const POP_GRAFFITI_THEMES: readonly string[] = ['pop-day'];

export function themeHasGraffiti(theme: string | null | undefined): boolean {
  return !!theme && POP_GRAFFITI_THEMES.includes(theme);
}
