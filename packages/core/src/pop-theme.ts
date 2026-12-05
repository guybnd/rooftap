// Pop (Dec 2026, Hearth section 10.5): the comic-sticker day theme, the
// default by day. Each page wears four colours: its section hue (the page
// colour), one opposite accent, a cool ground tint and a cool button tint.
// Cards take their tile's hue. This file holds the colour maths and the
// marker-stroke generator so web and phone paint the same thing.
//
// Rule from Guy: no brown, tan, cream or amber anywhere. A deep shade of a
// warm hue (orange, gold, coral) reads brown, so warm hues get bright
// shadows and ink glyphs, and gold fills turn lemon.
import { clampChroma, formatHex, hsl as toHsl, oklch as toOklch } from 'culori';
import { SECTION_HUES, isCustomHue, type NamedHue, type SectionHue } from './section-hues';

/** Pop's ink: outlines, text and hard shadows. */
export const POP_INK = '#161616';
/** Pop's secondary text. Never grey. */
export const POP_INK_SOFT = '#2C2C36';
/** Warning chips and dots: clean yellow, never amber. */
export const POP_WARN_CHIP = '#FFE566';
export const POP_WARN_DOT = '#FFCC00';
/** The roof (capture) button. */
export const POP_ROOF = '#E8452C';

export interface PopPage {
  /** The page colour: the section hue at full strength. */
  page: string;
  /** The opposite accent: the picked filter, the main button, marker strokes. */
  accent: string;
  /** The cool colour the page ground is faintly tinted with. */
  ground: string;
  /** The cool colour sticker buttons are tinted with. */
  button: string;
  /** Set on Vapor (night) page sets: popTints then paints the night values. */
  night?: boolean;
}

/**
 * Hand-picked page sets. Home, Tasks, Groceries and Costs are Guy's approved
 * mocks; the rest follow the same rule: the accent is the opposite hue, and
 * the ground and button tints are cool when the hue is yellow or orange.
 */
export const POP_PAGES: Record<NamedHue, PopPage> = {
  coral: { page: '#FF5A6E', accent: '#C4F030', ground: '#12C4A4', button: '#FF5A6E' },
  lilac: { page: '#8B6CF6', accent: '#F5EE22', ground: '#8B6CF6', button: '#8B6CF6' },
  mint: { page: '#22C46A', accent: '#FF4FA3', ground: '#22C46A', button: '#22C46A' },
  sun: { page: '#FFC21F', accent: '#7A5CFF', ground: '#7A5CFF', button: '#7A5CFF' },
  sky: { page: '#3B9CFF', accent: '#FFD21F', ground: '#3B9CFF', button: '#3B9CFF' },
  peach: { page: '#FF8A3D', accent: '#2FB8FF', ground: '#2FB8FF', button: '#2FB8FF' },
  rose: { page: '#FF5FA8', accent: '#B8F02A', ground: '#FF5FA8', button: '#FF5FA8' },
  teal: { page: '#14C2B0', accent: '#FF6B9A', ground: '#14C2B0', button: '#14C2B0' },
  lime: { page: '#9BE22D', accent: '#B45CFF', ground: '#12B8A0', button: '#12B8A0' },
  orchid: { page: '#C85CF0', accent: '#C4F030', ground: '#C85CF0', button: '#C85CF0' },
  fern: { page: '#3DBB4F', accent: '#FF5FC0', ground: '#3DBB4F', button: '#3DBB4F' },
  olive: { page: '#A4C639', accent: '#8B5CFF', ground: '#3DBB9F', button: '#3DBB9F' },
  indigo: { page: '#5B6CFF', accent: '#FFE31F', ground: '#5B6CFF', button: '#5B6CFF' },
  cherry: { page: '#FF3D5E', accent: '#2DE0C0', ground: '#2DE0C0', button: '#FF3D5E' },
  slate: { page: '#6B7A99', accent: '#FFD21F', ground: '#6B7A99', button: '#6B7A99' },
};

function oklchOf(hex: string): { l: number; c: number; h: number } {
  const o = toOklch(hex);
  return { l: o?.l ?? 0.6, c: o?.c ?? 0, h: o?.h ?? 0 };
}

function hex(l: number, c: number, h: number): string {
  return (formatHex(clampChroma({ mode: 'oklch', l, c, h }, 'oklch')) ?? POP_INK).toUpperCase();
}

/** Orange, gold, coral and yellow: hues whose deep shades read as brown. */
export function isWarmHue(color: string): boolean {
  const { c, h } = oklchOf(color);
  return c > 0.04 && h >= 20 && h <= 115;
}

/** A page set for any hue; a module's own colour gets one worked out the same way. */
export function popPage(hue: SectionHue, night = false): PopPage {
  if (night) {
    const fill = vaporFill(isCustomHue(hue) ? hue : POP_PAGES[hue].page);
    return { page: fill, accent: VAPOR.pink, ground: VAPOR.ground, button: VAPOR.cyan, night: true };
  }
  if (!isCustomHue(hue)) return POP_PAGES[hue];
  const { l, c, h } = oklchOf(hue);
  const page = hex(Math.max(l, 0.66), Math.max(c, 0.14), h);
  const accent = hex(0.88, 0.2, (h + 180) % 360);
  const cool = isWarmHue(hue) ? hex(0.62, 0.2, (h + 180) % 360) : page;
  return { page, accent, ground: cool, button: cool };
}

/** The hue a section's cards and tiles are drawn from: its bright glow colour. */
function baseOf(hue: SectionHue): string {
  return isCustomHue(hue) ? hue : SECTION_HUES[hue].light.glow;
}

export interface PopTile {
  /** A small one-section card's flat fill. */
  cardFill: string;
  /** That card's hard shadow: a deep shade, or a bright one on warm hues. */
  cardShadow: string;
  /** The blob icon tile's fill. */
  tile: string;
  /** The glyph on that tile: a deep shade, or ink on warm hues. */
  glyph: string;
  /** The top bar sticker for this section, and its bigger open state. */
  sticker: string;
  stickerOpen: string;
}

/** A hue's card, tile and sticker colours under Pop. */
export function popTile(hue: SectionHue, night = false): PopTile {
  const base = baseOf(hue);
  if (night) {
    // Vapor: solid blocks in one of five night colours, ink glyphs, and a
    // hard shadow in the opposite colour.
    const name = vaporName(base);
    const fill = VAPOR[name];
    return { cardFill: fill, cardShadow: VAPOR[VAPOR_OPPOSITE[name]], tile: fill, glyph: VAPOR.ink, sticker: fill, stickerOpen: fill };
  }
  const { h } = oklchOf(base);
  const warm = isWarmHue(base);
  // Gold panels go lemon: a little toward green so they never look amber.
  const gold = warm && h >= 60;
  return {
    cardFill: gold ? hex(0.93, 0.13, h + 14) : hex(0.86, 0.1, h),
    cardShadow: warm ? hex(0.76, 0.18, h) : hex(0.5, 0.15, h),
    tile: gold ? hex(0.93, 0.12, h + 14) : hex(0.9, 0.08, h),
    glyph: warm ? POP_INK : hex(0.36, 0.13, h),
    sticker: gold ? hex(0.92, 0.12, h + 14) : hex(0.88, 0.09, h),
    stickerOpen: gold ? hex(0.86, 0.17, h + 10) : hex(0.78, 0.15, h),
  };
}

/** Tints Pop paints from a page set. */
export interface PopTints {
  /** The page ground: white with a faint cool tint. */
  ground: string;
  /** Sticker button fill, tinted in the button colour (never white). */
  buttonFill: string;
  /** Field fill: a paler version of the button tint. */
  fieldFill: string;
  /** The bottom bar's fill. */
  barFill: string;
  /** The marker behind the big number: the accent, lifted so ink reads on it. */
  markHero: string;
  /** The marker behind section labels: a pale accent. */
  markLabel: string;
  /** The marker behind the picked bottom-bar tab: the page colour. */
  markTab: string;
  /** A keyword picture after a row title: a deep shade of the button colour (cool on warm pages, so never brown). */
  keywordMark: string;
}

function mix(a: string, b: string, t: number): string {
  const pa = oklchOf(a);
  const pb = oklchOf(b);
  // Mix in OKLab so hues don't swing through grey.
  const toLab = (p: { l: number; c: number; h: number }) => [p.l, p.c * Math.cos((p.h * Math.PI) / 180), p.c * Math.sin((p.h * Math.PI) / 180)];
  const la = toLab(pa);
  const lb = toLab(pb);
  const m = la.map((v, i) => v * (1 - t) + lb[i] * t);
  const c = Math.hypot(m[1], m[2]);
  const h = ((Math.atan2(m[2], m[1]) * 180) / Math.PI + 360) % 360;
  return hex(m[0], c, h);
}

export function popTints(page: PopPage): PopTints {
  if (page.night) {
    const p = oklchOf(page.page);
    // Section labels and the picked tab: a deep stroke of the page colour,
    // pink on lemon pages (a deep yellow goes brown).
    const deepHue = vaporName(page.page) === 'lemon' ? oklchOf(VAPOR.pink).h : p.h;
    return {
      ground: VAPOR.ground,
      buttonFill: VAPOR.cyan,
      fieldFill: VAPOR.panel,
      barFill: VAPOR.panel,
      markHero: VAPOR.lemon,
      markLabel: hex(0.45, 0.16, deepHue),
      markTab: hex(0.45, 0.16, deepHue),
      keywordMark: VAPOR.cyan,
    };
  }
  const b = oklchOf(page.button);
  const a = oklchOf(page.accent);
  const p = oklchOf(page.page);
  return {
    ground: mix('#FFFFFF', page.ground, 0.09),
    buttonFill: hex(0.92, 0.07, b.h),
    fieldFill: hex(0.965, 0.03, b.h),
    barFill: hex(0.95, 0.045, b.h),
    markHero: hex(Math.max(a.l, 0.74), a.c, a.h),
    // Pale marks are a white mix (pale yellows at low chroma read khaki).
    markLabel: mix(page.accent, '#FFFFFF', 0.42),
    // A gold page colour goes lemon, never a dark gold.
    markTab: isWarmHue(page.page) && p.h >= 60 ? hex(0.9, 0.17, p.h + 12) : hex(0.8, 0.17, p.h),
    keywordMark: hex(0.5, 0.2, b.h),
  };
}

/**
 * Organic blob corners for icon tiles, one per hue so a hue always wears the
 * same shape. CSS border-radius syntax, `h1 h2 h3 h4 / v1 v2 v3 v4` in %.
 */
export const POP_BLOBS: readonly string[] = [
  '58% 42% 55% 45% / 48% 60% 40% 52%',
  '42% 58% 38% 62% / 55% 45% 58% 42%',
  '65% 35% 50% 50% / 45% 55% 45% 55%',
  '50% 50% 62% 38% / 60% 40% 52% 48%',
  '38% 62% 48% 52% / 52% 48% 62% 38%',
  '60% 40% 40% 60% / 40% 60% 60% 40%',
];

/** The blob a hue wears, as an index into POP_BLOBS. */
export function popBlobIndex(hue: SectionHue): number {
  let h = 0;
  for (let i = 0; i < hue.length; i++) h = (h * 31 + hue.charCodeAt(i)) | 0;
  return Math.abs(h) % POP_BLOBS.length;
}

/** Comic card corners: `22px 26px 20px 28px / 26px 20px 28px 22px`. */
export const POP_CARD_CORNERS = { h: [22, 26, 20, 28], v: [26, 20, 28, 22] } as const;

export interface PopMarker {
  /** The SVG viewBox, `0 -1 104 <height>`; stretch it to the box (preserveAspectRatio none). */
  viewBox: string;
  /** One closed path per stroke. Overlaps should darken: draw with multiply, or at ~85% alpha. */
  paths: string[];
}

/**
 * A real marker mark: `lines` crisp strokes, small gaps (some overlap), each
 * with its own length, slant and wobble, seeded so the same seed always draws
 * the same mark. `tight` keeps the strokes to the box edge (labels and stat
 * card titles, so a stroke never leaks out of its card).
 */
export function popMarker(seed: number, lines: number, height = 40, tight = false): PopMarker {
  let s = (seed * 7919 + 13) >>> 0;
  const r = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const f = (n: number) => n.toFixed(1);
  const th = (height / (lines - 0.15 * (lines - 1))) * (0.92 + r() * 0.1);
  let y = 0;
  const paths: string[] = [];
  for (let i = 0; i < lines; i++) {
    const gap = i === 0 ? 0 : r() < 0.5 ? -(th * 0.16 + r() * th * 0.1) : th * 0.07 + r() * th * 0.08;
    y += i === 0 ? 1 : th + gap;
    const x0 = tight ? 0.5 + r() * 3 : 2 + r() * 9;
    const x1 = tight ? 99 + r() * 4 : 91 + r() * 8;
    const sl = (r() - 0.5) * 3.2;
    const t = th * (0.86 + r() * 0.2);
    const w = () => (r() - 0.5) * 1.3;
    const a = [x0, y + sl];
    const b = [x1, y - sl];
    const c = [x1 - 1.5 - r() * 2.5, y - sl + t];
    const d = [x0 + 1 + r() * 2.5, y + sl + t];
    paths.push(
      `M${f(a[0])} ${f(a[1])} Q${f((a[0] + b[0]) / 2)} ${f((a[1] + b[1]) / 2 + w())} ${f(b[0])} ${f(b[1])} ` +
        `Q${f(b[0] + 1.2)} ${f((b[1] + c[1]) / 2)} ${f(c[0])} ${f(c[1])} ` +
        `Q${f((c[0] + d[0]) / 2)} ${f((c[1] + d[1]) / 2 + w())} ${f(d[0])} ${f(d[1])} ` +
        `Q${f(d[0] - 1.4)} ${f((a[1] + d[1]) / 2)} ${f(a[0])} ${f(a[1])}Z`
    );
  }
  return { viewBox: `0 -1 104 ${f(y + th + 2)}`, paths };
}

/** A marker as a standalone SVG document (web masks and backgrounds). */
export function popMarkerSvg(marker: PopMarker, fill = '#000', opacity = 0.86): string {
  const body = marker.paths.map((d) => `<path fill="${fill}" fill-opacity="${opacity}" d="${d}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${marker.viewBox}" preserveAspectRatio="none">${body}</svg>`;
}

/** The bottom bar's pen-in: each line takes this long, the next starting this much later, alternating direction. */
export const POP_PEN_LINE_MS = 130;
export const POP_PEN_STAGGER_MS = 95;


// ── Vapor: Pop's night (Guy picked Dec 5) ───────────────────────────────────
// A dark purple ground with a faint cyan grid, purple panels for lists, and
// five bright night colours at one strength for blocks, tiles and stickers.
// Ink outlines and hard shadows stay. No brown, tan or amber.

export type VaporName = 'pink' | 'lemon' | 'mint' | 'cyan' | 'lavender';

export const VAPOR = {
  pink: '#FF7FC0',
  lemon: '#F7ED6C',
  mint: '#35F3B5',
  cyan: '#45DCFC',
  lavender: '#C09AFF',
  /** The page ground. */
  ground: '#1A0034',
  /** The faint grid on the ground (cyan, about 12%). */
  grid: 'rgba(90, 205, 245, 0.12)',
  /** Lists, long cards, the bottom bar and fields. */
  panel: '#300D55',
  /** Dividers inside panels. */
  divider: '#43236B',
  /** Outlines and text on bright blocks. */
  ink: '#1A0B3A',
  /** Text on the ground and on panels. */
  text: '#FFFFFF',
  /** Secondary text on the ground and on panels. */
  sub: '#EADCFF',
  /** Secondary text on bright blocks. */
  inkSoft: '#3B2466',
} as const;

/** Each night colour's hard-shadow partner. */
export const VAPOR_OPPOSITE: Record<VaporName, VaporName> = {
  pink: 'cyan',
  cyan: 'pink',
  lemon: 'pink',
  mint: 'lavender',
  lavender: 'mint',
};

/** The night colour a hue maps to: reds and oranges pink, yellows lemon, greens mint, blues cyan, violets lavender. */
export function vaporName(color: string): VaporName {
  const o = toHsl(color);
  if (!o || (o.s ?? 0) < 0.08 || o.h === undefined) return 'cyan';
  const h = o.h;
  if (h < 38 || h >= 320) return 'pink';
  if (h < 80) return 'lemon';
  if (h < 170) return 'mint';
  if (h < 250) return 'cyan';
  return 'lavender';
}

/** A hue's night colour. */
export function vaporFill(color: string): string {
  return VAPOR[vaporName(color)];
}

/** The big number's night marker: three hard bands, top to bottom. */
export const VAPOR_HERO_BANDS: readonly [string, string, string] = [VAPOR.lemon, mix(VAPOR.lemon, VAPOR.pink, 0.5), VAPOR.pink];
