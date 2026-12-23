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
import { PERSON_COLOURS, POP_STATUS } from './pop-palette';
import { POP_LOOKS, type PopBlockName, type PopLook } from './pop-look';
import { SECTION_HUES, isCustomHue, type NamedHue, type SectionHue } from './section-hues';
import { conditionForWeatherCode } from './weather-tips';

/** Pop's ink: outlines, text and hard shadows. */
export const POP_INK = POP_LOOKS.day.ink;
/** Pop's secondary text. Never grey. */
export const POP_INK_SOFT = POP_LOOKS.day.textSoft;
/** The roof (capture) button. */
export const POP_ROOF = '#E8452C';

/** A page's four colours. */
export interface PopPageColours {
  /** The page colour: the section hue at full strength. */
  page: string;
  /** The opposite accent: the picked filter, the main button, marker strokes. */
  accent: string;
  /** The cool colour the page ground is faintly tinted with. */
  ground: string;
  /** The cool colour sticker buttons are tinted with. */
  button: string;
}

export interface PopPage extends PopPageColours {
  /** The look these colours belong to (pop-look.ts): popTints and every part on the page read its roles. */
  look: PopLook;
}

/**
 * Hand-picked page sets. Home, Tasks, Groceries and Costs are Guy's approved
 * mocks; the rest follow the same rule: the accent is the opposite hue, and
 * the ground and button tints are cool when the hue is yellow or orange.
 */
export const POP_PAGES: Record<NamedHue, PopPageColours> = {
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

/**
 * A block's hard shadow (Guy's audit pick, Dec 5: "a deeper shade of its own
 * fill, or ink"): never another hue. Warm fills (yellow, orange, gold) take
 * ink, as their deep shades read as brown; near-neutral fills take ink too.
 */
export function popDeepShade(fill: string, ink: string = POP_INK): string {
  const { l, c, h } = oklchOf(fill);
  if (c < 0.04 || isWarmHue(fill)) return ink;
  return hex(Math.min(0.5, Math.max(0.3, l - 0.34)), Math.min(c * 0.9, 0.18), h);
}

/** A quiet recess (a meter's chip, a small pill) on a bright block at night: 10% ink over the fill, as the web's `--pop-muted-in`. */
export function popMutedOn(fill: string, ink: string): string {
  const at = (c: string, i: number) => parseInt(c.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round(at(fill, i) * 0.9 + at(ink, i) * 0.1).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Vapor: the calmer version of a bright block (Guy's audit pick "night
 * blocks" D): every block but the screen's main card keeps its colour at
 * 85% saturation, so one card leads.
 */
export function popCalm(fill: string): string {
  const { l, c, h } = oklchOf(fill);
  return hex(l, c * 0.85, h);
}

// One object per hue and look, so a style that keys on the page keeps still.
const popPages = new Map<string, PopPage>();

/** A page set for any hue; a module's own colour gets one worked out the same way. */
export function popPage(hue: SectionHue, look: PopLook = POP_LOOKS.day): PopPage {
  const key = `${look.id}:${hue}`;
  const held = popPages.get(key);
  if (held) return held;
  const page = Object.freeze({ ...workOutPopPage(hue, look), look });
  popPages.set(key, page);
  return page;
}

function workOutPopPage(hue: SectionHue, look: PopLook): PopPageColours {
  if (look.blocks) {
    const fill = popBlockFill(isCustomHue(hue) ? hue : POP_PAGES[hue].page, look);
    return { page: fill, accent: look.blocks[look.fixed.accent], ground: look.ground, button: look.blocks[look.fixed.button] };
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

// Worked out once per hue and look (HOUP-1043): every leading tile, sticker
// and widget asks on each render, and the oklch maths was ~4% of a cold
// Documents open. A household has a handful of hues, so the cache stays tiny.
const popTiles = new Map<string, PopTile>();

/** A hue's card, tile and sticker colours under Pop. The same object for the same hue and look. */
export function popTile(hue: SectionHue, look: PopLook = POP_LOOKS.day): PopTile {
  const key = `${look.id}:${hue}`;
  const held = popTiles.get(key);
  if (held) return held;
  const tile = Object.freeze(workOutPopTile(hue, look));
  popTiles.set(key, tile);
  return tile;
}

function workOutPopTile(hue: SectionHue, look: PopLook): PopTile {
  const base = baseOf(hue);
  if (look.blocks) {
    // A dark look: solid blocks in one of its five colours, ink glyphs, and a
    // hard shadow in a deep shade of the block (audit pick, Dec 5).
    const fill = popBlockFill(base, look);
    return { cardFill: fill, cardShadow: popDeepShade(fill, look.ink), tile: fill, glyph: look.ink, sticker: fill, stickerOpen: fill };
  }
  const { h } = oklchOf(base);
  const warm = isWarmHue(base);
  // Gold panels go lemon: a little toward green so they never look amber.
  const gold = warm && h >= 60;
  const cardFill = gold ? hex(0.93, 0.13, h + 14) : hex(0.86, 0.1, h);
  return {
    cardFill,
    // A deep shade of its own fill, ink on warm fills (audit pick, Dec 5).
    cardShadow: popDeepShade(cardFill),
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
  /** The main button, and the thumb of the slide to finish. */
  main: string;
  /** The picked tab or tile among stickers. */
  picked: string;
  /** A progress meter's fill. */
  meter: string;
  /** Chart columns: the strong series, the soft one, and a two-step meter's track. */
  chartStrong: string;
  chartSoft: string;
  meterTrack: string;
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
  const { look } = page;
  if (look.blocks) {
    const { blocks, fixed } = look;
    const p = oklchOf(page.page);
    // Section labels and the picked tab: a deep stroke of the page colour,
    // pink on lemon pages (a deep yellow goes brown).
    const deepHue = popBlockName(page.page) === 'lemon' ? oklchOf(blocks.pink).h : p.h;
    return {
      ground: look.ground,
      buttonFill: page.button,
      fieldFill: look.panel,
      barFill: look.panel,
      markHero: blocks[fixed.hero],
      markLabel: hex(0.45, 0.16, deepHue),
      markTab: hex(0.45, 0.16, deepHue),
      keywordMark: page.button,
      main: blocks[fixed.main],
      picked: page.accent,
      meter: blocks[fixed.meter],
      chartStrong: page.button,
      chartSoft: blocks[fixed.chartSoft],
      meterTrack: blocks[fixed.main],
    };
  }
  const b = oklchOf(page.button);
  const a = oklchOf(page.accent);
  const p = oklchOf(page.page);
  const markHero = hex(Math.max(a.l, 0.74), a.c, a.h);
  const buttonFill = hex(0.92, 0.07, b.h);
  return {
    ground: mix('#FFFFFF', page.ground, 0.09),
    buttonFill,
    fieldFill: hex(0.965, 0.03, b.h),
    barFill: hex(0.95, 0.045, b.h),
    markHero,
    // Pale marks are a white mix (pale yellows at low chroma read khaki).
    markLabel: mix(page.accent, '#FFFFFF', 0.42),
    // A gold page colour goes lemon, never a dark gold.
    markTab: isWarmHue(page.page) && p.h >= 60 ? hex(0.9, 0.17, p.h + 12) : hex(0.8, 0.17, p.h),
    keywordMark: hex(0.5, 0.2, b.h),
    main: page.accent,
    picked: markHero,
    meter: page.page,
    chartStrong: page.page,
    chartSoft: buttonFill,
    meterTrack: look.panel,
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
/**
 * A label's marker (audit pick "tags" D, Guy's idea, Dec 5): one thick
 * organic stroke behind the whole label, no bands or gaps. viewBox 0 0 100 40,
 * stretched to the label (preserveAspectRatio none).
 */
export const POP_LABEL_STROKE = {
  viewBox: '0 0 100 40',
  path: 'M3 5 C18 2 34 6 52 3 C70 1 86 5 98 3 L100 9 L98 21 L100 33 C84 38 66 34 50 37 C32 39 16 35 1 37 L3 26 L0 14 Z',
} as const;

/** That stroke as a mask SVG (the web's label masks). */
export function popLabelStrokeSvg(fill = '#000'): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${POP_LABEL_STROKE.viewBox}" preserveAspectRatio="none"><path d="${POP_LABEL_STROKE.path}" fill="${fill}"/></svg>`;
}

export const POP_PEN_LINE_MS = 130;
export const POP_PEN_STAGGER_MS = 95;

/**
 * Check-off (Guy's pick C, Dec 6): a ticked item dims, one thin pen line
 * runs through the middle of its small letters, and a tilted Done sticker
 * slams onto the end of the row while the item waits in place. Both apps
 * read these, so the stamp lands on the same beat everywhere.
 */
export const DONE_STAMP = {
  /** Wait after the tick before the sticker drops in. */
  delayMs: 120,
  /** The slam: big and faded, squashes past its size, settles. */
  slamMs: 300,
  /** Where in the slam it hits the row (the haptic fires here). */
  hitAt: 0.65,
  fromScale: 2.3,
  fromTiltDeg: -14,
  squashScale: 0.86,
  overshootScale: 1.04,
  tiltDeg: -8,
} as const;

/** The thin line through a done item's label: draw time and where it sits (fraction of the line box). */
export const DONE_LINE = { drawMs: 150, top: 0.58, thickness: 1.8 } as const;

/** A done item's label opacity, so the line and the words both stay readable. */
export const DONE_TEXT_OPACITY = 0.5;


export type PopStatus = keyof typeof POP_STATUS;

/** Map a theme fill class (bg-success, bg-warning, bg-destructive) to a Pop status. */
export function popStatusOfClass(fillClass: string | undefined): PopStatus | null {
  if (!fillClass) return null;
  if (/(^|\s)bg-destructive(\s|$)/.test(fillClass)) return 'over';
  if (/(^|\s)bg-warning(\s|$)/.test(fillClass)) return 'low';
  return null;
}


let householdOrder: readonly string[] = [];

/**
 * The household's members in the order they joined (then by id, so every
 * device agrees). The apps' data cache calls this whenever the members load,
 * so every avatar and fin reads the same order without passing it around.
 */
export function setHouseholdMembers(members: readonly { user_id: string; joined_at?: string | null }[]): void {
  householdOrder = [...members]
    .map((m) => ({ id: m.user_id, at: m.joined_at ?? '' }))
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((m) => m.id)
    .filter((id, i, all) => all.indexOf(id) === i);
}

/**
 * Pop person colour: one per person, the same in day and night, used by the
 * avatar and the row fin alike. A household member takes the colour of their
 * place in the household (setHouseholdMembers); anyone else, such as a former
 * member, falls back to a stable pick from their id.
 */
export function popPersonColour(userId: string): string {
  const i = householdOrder.indexOf(userId);
  if (i >= 0) return PERSON_COLOURS[i % PERSON_COLOURS.length];
  let h = 0;
  for (let k = 0; k < userId.length; k++) h = (h * 31 + userId.charCodeAt(k)) >>> 0;
  return PERSON_COLOURS[h % PERSON_COLOURS.length];
}

/** Each block colour's opposite: the hard-shadow partner a dark look pairs it with. */
export const POP_BLOCK_OPPOSITE: Record<PopBlockName, PopBlockName> = {
  pink: 'cyan',
  cyan: 'pink',
  lemon: 'pink',
  mint: 'lavender',
  lavender: 'mint',
};

/** The block colour a hue maps to: reds and oranges pink, yellows lemon, greens mint, blues cyan, violets lavender. */
export function popBlockName(color: string): PopBlockName {
  const o = toHsl(color);
  if (!o || (o.s ?? 0) < 0.08 || o.h === undefined) return 'cyan';
  const h = o.h;
  if (h < 38 || h >= 320) return 'pink';
  if (h < 80) return 'lemon';
  if (h < 170) return 'mint';
  if (h < 250) return 'cyan';
  return 'lavender';
}

/** A hue's block colour under a dark look; the colour itself under a light one. */
export function popBlockFill(color: string, look: PopLook): string {
  return look.blocks ? look.blocks[popBlockName(color)] : color;
}

/** The opposite of a block colour under a dark look (a web card's drop, a widget's shadow). */
export function popBlockOpposite(fill: string, look: PopLook): string {
  return look.blocks ? look.blocks[POP_BLOCK_OPPOSITE[popBlockName(fill)]] : look.ink;
}

/**
 * Home feed colour (Guy's pick H, Dec 6): an overdue card fills pink-red and
 * a card due today fills yellow; tomorrow and later stay white, so colour
 * means "act on this now". A left band in the colour of who it is for runs
 * down every assigned card.
 */
export type FeedRowTone = 'late' | 'today';

export function popDueFill(tone: FeedRowTone, look: PopLook): string {
  return look[tone];
}

/** A to-do's due colour by its due date (YYYY-MM-DD): late before today, today on it, none later or undated. */
export function taskDueTone(dueISO: string | null | undefined, todayISO: string): FeedRowTone | null {
  if (!dueISO) return null;
  const day = dueISO.slice(0, 10);
  if (day < todayISO) return 'late';
  return day === todayISO ? 'today' : null;
}

/** The tone of a feed group ('earlier' or a YYYY-MM-DD key), or null for later and undated groups. */
export function feedGroupTone(groupKey: string, todayISO: string): FeedRowTone | null {
  if (groupKey === 'earlier') return 'late';
  if (groupKey === todayISO) return 'today';
  return null;
}

/**
 * A household member's pill colour: the same colour as their avatar
 * (popPersonColour), so a pill and a face always match (Guy, Dec 6). Null for
 * an unknown or missing id. The same in every look: the avatar colours read
 * on both grounds.
 */
export function memberColor(userId: string | null | undefined, memberIds: readonly string[]): string | null {
  if (!userId || !memberIds.includes(userId)) return null;
  return popPersonColour(userId);
}

/**
 * The colours of everyone a row is for, in the order they were added, one
 * per person (Guy, Dec 6: a shared to-do wears a striped pill). Falls back to
 * the one `assignedTo` person; unknown people are skipped.
 */
export function memberColors(
  item: { assignedTo?: string | null; assignees?: readonly string[] | null },
  memberIds: readonly string[],
): string[] {
  const ids = item.assignees && item.assignees.length > 0 ? item.assignees : item.assignedTo ? [item.assignedTo] : [];
  const out: string[] = [];
  for (const id of new Set(ids)) {
    const c = memberColor(id, memberIds);
    if (c) out.push(c);
  }
  return out;
}

/**
 * CSS for a person pill: one colour, or one block per person, top to bottom,
 * with a 2px `ink` line between blocks (Guy's pick B, Dec 7), so close
 * colours stay apart.
 */
export function blockBandCss(colors: readonly string[], ink: string): string | null {
  if (colors.length === 0) return null;
  if (colors.length === 1) return colors[0];
  const n = colors.length;
  const at = (i: number) => `${((i * 100) / n).toFixed(3).replace(/\.?0+$/, '')}%`;
  const stops = colors.map((c, i) => {
    const from = i === 0 ? '0%' : `calc(${at(i)} + 1px)`;
    const to = i === n - 1 ? '100%' : `calc(${at(i + 1)} - 1px)`;
    const line = i === n - 1 ? '' : `, ${ink} ${to} calc(${at(i + 1)} + 1px)`;
    return `${c} ${from} ${to}${line}`;
  });
  return `linear-gradient(to bottom, ${stops.join(', ')})`;
}

// ── Home header weather and tips (Guy's pick B, Dec 6) ──────────────────────
// Under Pop the weather is a coloured sticker beside the Hero and each tip a
// small coloured tile, so the header is not all black and white ("Colors
// tho"). The weather wears the colour of the sky: yellow in sun, blue under
// cloud or rain, pale blue in snow, lilac after sunset. Ink text on every fill.

/** Day fills for the weather sticker and the tip tiles. */
export const POP_SKY = {
  sun: '#FFE566',
  cloud: '#B8DCFF',
  rain: '#8CC4FF',
  snow: '#DCEEFF',
  night: '#CDB8FF',
  sunset: '#FFB38A',
  drying: '#8EEBC4',
} as const;
export type PopSkyName = keyof typeof POP_SKY;

/** The same skies as a dark look's block colours. */
const POP_SKY_BLOCK: Record<PopSkyName, PopBlockName> = {
  sun: 'lemon',
  cloud: 'cyan',
  rain: 'cyan',
  snow: 'cyan',
  night: 'lavender',
  sunset: 'pink',
  drying: 'mint',
};

/**
 * The sky band on the Pop Home header (Guy's pick B, Dec 11, HOUP-842): the weather and the tips in one band
 * in the colour of the sky, under the date, with the count and the people under it. Numbers from the pick
 * page's mock (design/home-header-tight/src/mocks.mjs, option B). Px on a 412 px phone.
 */
export const POP_SKY_BAND = {
  /**
   * Corner radius. Guy's round 4 pick "Soft" (Dec 11, HOUP-883): the band is a pale wash of the sky colour
   * (popSkyWash) with no outline and no drop, so the count is the only sticker in the header.
   */
  radius: 16,
  pad: { x: 10, y: 8 },
  /** Gap between the band's items. */
  gap: 9,
  iconPx: 20,
  tempPx: 21,
  /** Gap between the icon and the temperature. */
  tempGap: 6,
  /** The condition word(s). */
  conditionPx: 14,
  /** A thin ink rule between the weather and the tips. */
  divider: { width: 2, opacity: 0.25 },
  /** Each tip: a plain icon and a short label (round 4 top A). */
  tipIconPx: 15,
  tipPx: 14,
  tipGap: 4,
  /** How far the sky colour is washed toward white by day (#B8DCFF to #E3F0FF in the mock). */
  wash: 0.6,
  /** At night the wash is the sky colour at this opacity over the ground. */
  nightWash: 0.2,
  /** The settings button beside the band: a small white sticker. */
  gear: { px: 40, radius: 12, line: 2.5, drop: 's' as const, iconPx: 19, gap: 8 },
  /** Space above the band (it is the header's first row), under the band to the count row; the meter sits `meterGap` under the count row. */
  topGap: 0,
  countGap: 14,
  meterGap: 12,
  /** The count beside "to do today", and the label's size and line height. */
  numPx: 72,
  labelPx: 24,
  labelLineHeight: 1.02,
  /** Gap between the count and the label. */
  labelGap: 14,
  /** The date under "to do today" (round 4 top A: the date-only top row is gone). */
  datePx: 15,
  dateGap: 4,
  dateInk: '#3a3a3a',
  /** The people stacked at the count row's right end: avatar size and the gap between them. */
  avatarPx: 22,
  peoplePx: 15,
  peopleGap: 8,
} as const;

/** Which sky colour a weather code wears; after sunset a clear or cloudy sky is night. */
export function popSkyName(weatherCode: number, afterSunset = false): PopSkyName {
  const { condition } = conditionForWeatherCode(weatherCode);
  if (condition === 'snow' || condition === 'snow-showers') return 'snow';
  if (condition === 'drizzle' || condition === 'rain' || condition === 'showers' || condition === 'thunderstorm') return 'rain';
  if (afterSunset) return 'night';
  if (condition === 'clear' || condition === 'partly-cloudy') return 'sun';
  return 'cloud';
}

/** A sky colour's fill and hard shadow (a deeper shade of the fill, or ink) in a look. */
export function popSkyFill(name: PopSkyName, look: PopLook = POP_LOOKS.day): { fill: string; shadow: string } {
  const fill = look.blocks ? look.blocks[POP_SKY_BLOCK[name]] : POP_SKY[name];
  return { fill, shadow: look.blocks ? look.ink : popDeepShade(fill, look.ink) };
}

/**
 * The soft band's fill (round 4 "Soft", HOUP-883): by day the sky colour washed toward white; at night the night
 * sky colour at a low opacity over the ground, so the band sits back on the dark page too.
 */
export function popSkyWash(name: PopSkyName, look: PopLook = POP_LOOKS.day): string {
  if (look.blocks) {
    const a = Math.round(POP_SKY_BAND.nightWash * 255).toString(16).padStart(2, '0');
    return `${look.blocks[POP_SKY_BLOCK[name]]}${a}`.toUpperCase();
  }
  const hex = POP_SKY[name].slice(1);
  const out = [0, 2, 4].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16);
    return Math.round(c + (255 - c) * POP_SKY_BAND.wash).toString(16).padStart(2, '0');
  });
  return `#${out.join('')}`.toUpperCase();
}

/** The tile colour for a Home tip glyph. */
export function popTipSky(glyph: string): PopSkyName {
  switch (glyph) {
    case 'uv':
    case 'hot':
      return 'sun';
    case 'sunset':
      return 'sunset';
    case 'drying':
      return 'drying';
    case 'rain':
      return 'rain';
    default:
      return 'snow';
  }
}

/** Before this hour the sky counts as night (the payload has no sunrise). */
const SKY_DAWN_HOUR = 6;

/** Whether the sky is dark now: before dawn, or past today's sunset ("YYYY-MM-DDTHH:MM" from Open-Meteo). */
export function isSkyDark(sunset: string | undefined, now: Date): boolean {
  if (now.getHours() < SKY_DAWN_HOUR) return true;
  const m = sunset?.match(/T(\d{2}):(\d{2})/);
  if (!m) return false;
  return now.getHours() * 60 + now.getMinutes() >= Number(m[1]) * 60 + Number(m[2]);
}
