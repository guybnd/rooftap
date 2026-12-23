// A Pop look: every colour the hard-sticker parts paint, by what the colour
// is for. A theme whose kit says `sticker: 'hard'` points at one look
// (theme-kit.ts `look`), and every shared part, screen, web variable and
// night CSS rule reads the look's roles. No part chooses a colour by asking
// whether it is night, so a new theme of this shape is one table here, one
// kit row and one token row (.docs/design/new-theme.md).
//
// `dark` is structure, not colour: a dark look has a dark ground with bright
// blocks on it, so text on a block and text on the ground are not the same.

/** The five bright block colours a dark look paints its cards, tiles and stickers in. */
export type PopBlockName = 'pink' | 'lemon' | 'mint' | 'cyan' | 'lavender';

/** What each colour of a look is for. */
export interface PopRoles {
  /** Outlines, hard drops, and letters and icons on any bright fill. */
  ink: string;
  /** Secondary letters on a bright fill. */
  inkSoft: string;
  /** Letters on the ground and on panels. */
  text: string;
  /** Secondary letters on the ground and on panels. */
  textSoft: string;
  /** Small print on a panel (the today bar's key). */
  textFaint: string;
  /** An outline drawn straight on the ground or a panel, where `ink` would not show. */
  line: string;
  /** The dashed outline of something not set yet, and of the item sheet's move buttons. */
  edge: string;
  /** The rule between rows. */
  rule: string;
  /** The thin rim of a small value chip. */
  chipRim: string;
  /** Lists, long cards and fields that are no one section's colour. */
  panel: string;
  /** A tab that is not picked, flat on the ground. */
  segment: string;
  /** A field, row or menu that sits on a bright block. */
  onBlock: string;
  /** The drop of a sticker that floats over the page (tab bar, + menu, Costs tiles). */
  glow: string;
  /** The drop of a stamp, darker than the ground it lands on. */
  stampDrop: string;
  /** The drop of a pill sticker (popSticker). */
  stickerDrop: string;
  /** The Done and All clear stamps. */
  go: string;
  /** A ticked box and a meter that is full. */
  ticked: string;
  /** The picked row of a sheet, and the fill of a row due today. */
  today: string;
  /** The fill of a row that is late. */
  late: string;
  /** A quiet icon chip in a sheet, and the same chip on a row that deletes. */
  quiet: string;
  danger: string;
  /** The stroke under a number that needs a look, and the All clear flame. */
  alert: string;
  flame: string;
  /** The All clear streak chip and its drop. */
  streak: string;
  streakDrop: string;
  /** Diagonal lines in a meter or an empty track. */
  hatch: string;
  /** The folded strip of a peeled row, and the same strip on a white row. */
  flap: string;
  flapOnWhite: string;
  /** The page washes out in this under a row that is held up. */
  scrim: string;
  /** Near-black in every look: a tick on a white knob, the words on the item sheet's moves, and the see-through shades (halftone dots, a picked tab's drop). */
  black: string;
  /** The shade under the lip of a peeled row. */
  lipShade: string;
  /** Letters on a soft fill that is the same in every look (a stat tile, a face's initial), and their second line. */
  softInk: string;
  softInkSoft: string;
  /** Warning letters on a panel, a warning chip and a warning dot. */
  warnText: string;
  warnChip: string;
  warnDot: string;
  /** The empty part of a striped meter on the web, and its lines. */
  meterGround: string;
  meterHatch: string;
}

interface PopLookBase extends PopRoles {
  /** Stable name, also the key of any style cache. */
  id: string;
}

/** A light look: cards, tiles, buttons and the ground are tints of each page's own hue (popPage, popTile, popTints). */
export interface PopLightLook extends PopLookBase {
  dark: false;
  blocks: null;
  ground: null;
  grid: null;
  fixed: null;
  /**
   * Small letters in the interactive colour (`text-primary`): the theme's
   * coral a step darker, so they read on a panel, on the ground and on their
   * own faint tint. Fills, rings and big shapes keep the theme's coral.
   */
  link: string;
  /** The same letters on a card in its section's own colour. */
  linkOnTile: string;
}

/** A dark look: one ground for every page, and bright blocks in five colours of its own. */
export interface PopDarkLook extends PopLookBase {
  dark: true;
  /** Every section wears the nearest of these. */
  blocks: Readonly<Record<PopBlockName, string>>;
  /** The page ground. */
  ground: string;
  /** The faint grid drawn on the ground. */
  grid: string;
  /** Parts that wear the same block colour on every page. */
  fixed: {
    /** The picked chip or tab, and the marker behind a label. */
    accent: PopBlockName;
    /** A quiet button and chip. */
    button: PopBlockName;
    /** The main button. */
    main: PopBlockName;
    /** The big number, and the hard glow behind it. */
    hero: PopBlockName;
    heroDrop: PopBlockName;
    /** A progress meter, and a chart's soft series. */
    meter: PopBlockName;
    chartSoft: PopBlockName;
  };
  /** A dark look's own interactive colour reads as it is. */
  link: null;
  linkOnTile: null;
}

export type PopLook = PopLightLook | PopDarkLook;

const INK = '#161616';

/** Pop by day. */
const DAY: PopLightLook = {
  id: 'day',
  dark: false,
  blocks: null,
  ground: null,
  grid: null,
  fixed: null,
  link: '#C43009',
  linkOnTile: '#A62300',
  ink: INK,
  inkSoft: '#3D3D3D',
  text: INK,
  // Never grey.
  textSoft: '#2C2C36',
  textFaint: '#555555',
  line: INK,
  edge: INK,
  rule: INK,
  chipRim: '#BDBDC4',
  panel: '#FFFFFF',
  segment: 'rgba(255,255,255,0.75)',
  onBlock: '#FFFFFF',
  glow: INK,
  stampDrop: INK,
  stickerDrop: 'rgba(22, 22, 22, 0.9)',
  go: '#D2F53C',
  ticked: '#C4F030',
  today: '#FFE14D',
  late: '#FF9AA6',
  quiet: '#EDEDED',
  danger: '#FFD0D4',
  alert: '#FF5A6E',
  flame: '#FF5A6E',
  streak: '#FFE566',
  streakDrop: INK,
  hatch: 'rgba(22,22,22,0.28)',
  flap: '#FFFFFF',
  flapOnWhite: '#E9ECF3',
  scrim: 'rgba(239,250,247,0.76)',
  black: INK,
  lipShade: 'rgba(22,22,22,0.24)',
  softInk: '#1A0B3A',
  softInkSoft: '#3D3456',
  warnText: INK,
  // Clean yellow, never amber.
  warnChip: '#FFE566',
  warnDot: '#FFCC00',
  meterGround: '#FFFFFF',
  meterHatch: 'rgba(22,22,22,0.55)',
};

const NIGHT_BLOCKS = { pink: '#FF7FC0', lemon: '#F7ED6C', mint: '#35F3B5', cyan: '#45DCFC', lavender: '#C09AFF' } as const;
const NIGHT_INK = '#1A0B3A';

/**
 * Vapor, Pop's night (Guy picked Dec 5): a dark purple ground with a faint
 * cyan grid, purple panels for lists, and five bright colours at one strength
 * for blocks, tiles and stickers. Ink outlines and hard shadows stay. No
 * brown, tan or amber.
 */
const NIGHT: PopDarkLook = {
  id: 'night',
  dark: true,
  blocks: NIGHT_BLOCKS,
  ground: '#1A0034',
  grid: 'rgba(90, 205, 245, 0.12)',
  fixed: { accent: 'pink', button: 'cyan', main: 'lemon', hero: 'lemon', heroDrop: 'pink', meter: 'mint', chartSoft: 'lavender' },
  link: null,
  linkOnTile: null,
  ink: NIGHT_INK,
  inkSoft: '#3B2466',
  text: '#FFFFFF',
  textSoft: '#EADCFF',
  textFaint: '#EADCFF',
  line: '#EADCFF',
  edge: NIGHT_BLOCKS.lavender,
  rule: '#43236B',
  chipRim: '#5B3A8A',
  panel: '#300D55',
  segment: 'transparent',
  onBlock: '#FFFFFF',
  glow: NIGHT_BLOCKS.pink,
  stampDrop: '#0D0020',
  stickerDrop: NIGHT_INK,
  go: NIGHT_BLOCKS.lemon,
  ticked: '#C4F030',
  today: NIGHT_BLOCKS.lemon,
  late: NIGHT_BLOCKS.pink,
  quiet: '#EADCFF',
  danger: NIGHT_BLOCKS.pink,
  alert: NIGHT_BLOCKS.pink,
  flame: '#912061',
  streak: NIGHT_BLOCKS.lavender,
  streakDrop: NIGHT_BLOCKS.mint,
  hatch: 'rgba(234,220,255,0.35)',
  flap: '#EADCFF',
  flapOnWhite: '#EADCFF',
  scrim: 'rgba(4,0,10,0.62)',
  black: INK,
  lipShade: 'rgba(6,0,14,0.45)',
  softInk: NIGHT_INK,
  softInkSoft: '#3D3456',
  warnText: NIGHT_BLOCKS.lemon,
  warnChip: NIGHT_BLOCKS.lemon,
  warnDot: NIGHT_BLOCKS.lemon,
  meterGround: NIGHT_INK,
  meterHatch: 'rgba(255,255,255,0.32)',
};

/** Every look. A new hard-sticker theme adds its table here and names it in its kit row. */
export const POP_LOOKS = { day: DAY, night: NIGHT } as const satisfies Record<string, PopLook>;

/** `inkSoft` as `--look-ink-soft`: the name a role, block or fixed colour has in the web's CSS. */
export function popLookVar(name: string): string {
  return `--look-${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
}

/**
 * A look as CSS custom properties for the web: every role, and on a dark look
 * its block colours and the parts that always wear one. A CSS rule reads
 * `var(--look-panel)`, so it holds for every look and names no theme
 * (apps/web lib/pop-css.ts puts them on the page).
 */
export function popLookCssVars(look: PopLook): string {
  const { id: _id, dark: _dark, blocks, fixed, ...roles } = look;
  const vars: Record<string, string> = {};
  for (const [name, value] of Object.entries(roles)) if (value !== null) vars[name] = value;
  if (blocks) {
    Object.assign(vars, blocks);
    for (const [name, block] of Object.entries(fixed)) vars[name] = blocks[block];
  }
  return Object.entries(vars).map(([name, value]) => `${popLookVar(name)}:${value}`).join(';');
}

/**
 * A colour a feature file keeps for itself (a rent month, a swipe command):
 * a literal by day, and on a dark look a literal or the name of a role or
 * block colour, so the dark side follows the look.
 */
export type PopLookColour = keyof PopRoles | PopBlockName | (string & {});
export interface PopPair {
  readonly day: PopLookColour;
  readonly night: PopLookColour;
}

/** A role or block name as this look's colour; anything else is a colour already. */
export function popColour(look: PopLook, colour: PopLookColour): string {
  if (look.blocks && colour in look.blocks) return look.blocks[colour as PopBlockName];
  return Object.prototype.hasOwnProperty.call(look, colour) ? String(look[colour as keyof PopRoles]) : colour;
}

/** The side of a day and night pair this look wears. */
export function popPick(look: PopLook, pair: PopPair): string {
  return popColour(look, look.dark ? pair.night : pair.day);
}
