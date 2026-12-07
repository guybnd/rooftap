// Hearth v2 (H2): section identity hues. Each section owns one hue, used in
// exactly two places: its leading tile (a tinted square with the section's
// glyph) and its screen glow. Never as text, meters, buttons or other fills:
// coral (`primary`) stays the only interactive colour and the status hues
// stay text, dots and 3px meters.
//
// Plain hex, not oklch like THEME_TOKENS: React Native takes hex as is, and
// web reads these through generated CSS variables (apps/web's
// section-hue-css.ts), so there is no second copy to keep in step.
import type { ThemeId } from './theme-colors';
import { isLightTheme, isStillTheme, type ColorScheme } from './theme-preference';
import { ALL_MANIFESTS } from './module-manifests';
import { clampChroma, formatHex, oklch as toOklch } from 'culori';

/**
 * A theme with its own section hue set instead of the Hearth light/dark
 * swatches (HUE_SETS). Named after the theme that wears it.
 */
export type HueSetId = 'sorbet-day' | 'sorbet-night' | 'lavender-day' | 'lavender-night' | 'graphite';

export const HUE_SET_IDS: readonly HueSetId[] = ['sorbet-day', 'sorbet-night', 'lavender-day', 'lavender-night', 'graphite'];

/**
 * Which swatch set a theme wears: its light/dark scheme, `ink` for the
 * e-paper theme, where every section shares one grey tile and the glow is
 * off, or a theme's own hue set.
 */
export type HueScheme = ColorScheme | 'ink' | HueSetId;

export function isHueSetId(value: unknown): value is HueSetId {
  return typeof value === 'string' && (HUE_SET_IDS as readonly string[]).includes(value);
}

/** Which swatch set a theme wears: `ink` for e-paper, its own hue set, or light/dark by its ground. */
export function themeHueScheme(themeId: ThemeId): HueScheme {
  if (isStillTheme(themeId)) return 'ink';
  if (isHueSetId(themeId)) return themeId;
  return isLightTheme(themeId) ? 'light' : 'dark';
}

/** The ground a hue scheme sits on: light, dark, or the e-paper greys. */
export function hueSchemeTone(scheme: HueScheme): ColorScheme | 'ink' {
  if (isHueSetId(scheme)) return scheme.endsWith('-day') ? 'light' : 'dark';
  return scheme;
}

/** The one grey swatch every section wears under the e-paper theme. */
export const INK_HUE_SWATCH: SectionHueSwatch = { tile: '#DCDCDC', glyph: '#1A1A1A', glow: '#1A1A1A' };

/** One of the curated hues, each with hand-tuned swatches for every scheme. */
export type NamedHue =
  | 'coral'
  | 'lilac'
  | 'mint'
  | 'sun'
  | 'sky'
  | 'peach'
  | 'rose'
  | 'teal'
  | 'lime'
  | 'orchid'
  | 'fern'
  | 'olive'
  | 'indigo'
  | 'cherry'
  | 'slate';

/** Any colour a module picks for its section, as `#rrggbb`. Its swatches are worked out per scheme (customHueSwatch). */
export type CustomHue = `#${string}`;

/** A section's hue: a curated one, or any colour its module picks. */
export type SectionHue = NamedHue | CustomHue;

/** Whether a hue is a module's own `#rrggbb` colour rather than a curated one. */
export function isCustomHue(hue: string): hue is CustomHue {
  return /^#[0-9a-f]{6}$/i.test(hue);
}

export interface SectionHueSwatch {
  /** Leading tile fill. */
  tile: string;
  /** Glyph drawn on the tile. */
  glyph: string;
  /** Glow colour; surfaces paint it at SECTION_GLOW_OPACITY. */
  glow: string;
}

export const SECTION_HUE_IDS: readonly NamedHue[] = [
  'coral',
  'lilac',
  'mint',
  'sun',
  'sky',
  'peach',
  'rose',
  'teal',
  'lime',
  'orchid',
  'fern',
  'olive',
  'indigo',
  'cherry',
  'slate',
];

// Night tiles are a dark tint with a light glyph; day tiles flip to a pale
// tint with a deep glyph. The glow keeps one mid hue on both.
export const SECTION_HUES: Record<NamedHue, Record<ColorScheme, SectionHueSwatch>> = {
  coral: {
    dark: { tile: '#4A1F17', glyph: '#FF9A80', glow: '#FF7A5C' },
    light: { tile: '#FFE3DA', glyph: '#B23A1F', glow: '#FF7A5C' },
  },
  lilac: {
    dark: { tile: '#2E2550', glyph: '#C9B6FF', glow: '#9C8BFF' },
    light: { tile: '#EAE4FF', glyph: '#5B45C9', glow: '#9C8BFF' },
  },
  mint: {
    dark: { tile: '#123F33', glyph: '#7FF0C4', glow: '#5FE0B0' },
    light: { tile: '#DDF6EC', glyph: '#17775A', glow: '#5FE0B0' },
  },
  sun: {
    dark: { tile: '#4A3510', glyph: '#FFD84D', glow: '#FFC93D' },
    light: { tile: '#FFF1C7', glyph: '#8A6200', glow: '#FFC93D' },
  },
  sky: {
    dark: { tile: '#11304F', glyph: '#9CCBFF', glow: '#7CB8FF' },
    light: { tile: '#E1EEFF', glyph: '#2763B5', glow: '#7CB8FF' },
  },
  peach: {
    dark: { tile: '#4A2416', glyph: '#FFB59A', glow: '#FF9A73' },
    light: { tile: '#FFE6DA', glyph: '#A14B26', glow: '#FF9A73' },
  },
  rose: {
    dark: { tile: '#4A1A33', glyph: '#FFB0D4', glow: '#FF7AB8' },
    light: { tile: '#FFE1EF', glyph: '#A3326A', glow: '#FF7AB8' },
  },
  teal: {
    dark: { tile: '#0F3B3F', glyph: '#7DE3E8', glow: '#4FD3DA' },
    light: { tile: '#DBF5F6', glyph: '#16707A', glow: '#4FD3DA' },
  },
  lime: {
    dark: { tile: '#2C3A10', glyph: '#D4F27A', glow: '#B8E34F' },
    light: { tile: '#EEF8D2', glyph: '#557A0E', glow: '#B8E34F' },
  },
  orchid: {
    dark: { tile: '#3E1A4A', glyph: '#EBAAFF', glow: '#D58BFF' },
    light: { tile: '#F6E3FB', glyph: '#8A2FA6', glow: '#D58BFF' },
  },
  // Rewards: the free gap on the wheel between lime and mint.
  fern: {
    dark: { tile: '#1C3A17', glyph: '#A8EE8E', glow: '#7FDB62' },
    light: { tile: '#E2F6DA', glyph: '#2F7A1C', glow: '#7FDB62' },
  },
  // Bin night: a yellow-green between sun and lime, darker and duller than lime.
  olive: {
    dark: { tile: '#33350F', glyph: '#DDE47A', glow: '#C6CF4A' },
    light: { tile: '#EEF0D0', glyph: '#636B12', glow: '#C6CF4A' },
  },
  indigo: {
    dark: { tile: '#1B2152', glyph: '#A9B4FF', glow: '#7083FF' },
    light: { tile: '#E4E8FF', glyph: '#3A49B8', glow: '#7083FF' },
  },
  // Occasions: a deep red between coral and rose.
  cherry: {
    dark: { tile: '#4A1420', glyph: '#FF9AAE', glow: '#F0506E' },
    light: { tile: '#FFDDE3', glyph: '#A8172F', glow: '#F0506E' },
  },
  slate: {
    dark: { tile: '#262B36', glyph: '#B9C2D4', glow: '#8A96AE' },
    light: { tile: '#E8EBF1', glyph: '#4A5468', glow: '#8A96AE' },
  },
};

// Themes with their own hue set. Sorbet: the same fourteen hues pushed to gummy-sweet chroma. Day tiles are
// candy pastels with a saturated glyph; night tiles glow like jelly.
export const HUE_SETS: Record<HueSetId, Record<NamedHue, SectionHueSwatch>> = {
  'sorbet-day': {
    coral: { tile: '#FFC7B6', glyph: '#CD2900', glow: '#FF8F70' },
    lilac: { tile: '#DFD3FF', glyph: '#794FDB', glow: '#C8AAFF' },
    mint: { tile: '#A0F3CE', glyph: '#008C4E', glow: '#00E9A5' },
    sun: { tile: '#F8DB94', glyph: '#9A5E00', glow: '#F7BA00' },
    sky: { tile: '#A8E5FF', glyph: '#0070D4', glow: '#38CDFF' },
    peach: { tile: '#FFCDA4', glyph: '#C63C00', glow: '#FF9B39' },
    rose: { tile: '#FFC4E5', glyph: '#C2267E', glow: '#FF8AD1' },
    teal: { tile: '#8DF1F7', glyph: '#00808F', glow: '#00E6F4' },
    lime: { tile: '#CFEAA4', glyph: '#507800', glow: '#A8D834' },
    orchid: { tile: '#FBCAFF', glyph: '#A33BB9', glow: '#F998FF' },
    fern: { tile: '#BAEFB4', glyph: '#008000', glow: '#74E269' },
    olive: { tile: '#E3E79A', glyph: '#6B7300', glow: '#D2DA3C' },
    indigo: { tile: '#C8DBFF', glyph: '#4D5FE5', glow: '#9BB9FF' },
    cherry: { tile: '#FFC2CC', glyph: '#C4002B', glow: '#FF6F86' },
    slate: { tile: '#D4DFEE', glyph: '#5E738F', glow: '#B0C6E3' },
  },
  'sorbet-night': {
    coral: { tile: '#752110', glyph: '#FFAD90', glow: '#FF6F4D' },
    lilac: { tile: '#46327C', glyph: '#DAC2FF', glow: '#B790FF' },
    mint: { tile: '#005531', glyph: '#50F9BD', glow: '#00D98E' },
    sun: { tile: '#5D3B00', glyph: '#FFD03F', glow: '#E9A400' },
    sky: { tile: '#00457D', glyph: '#70E1FF', glow: '#00B9FF' },
    peach: { tile: '#712900', glyph: '#FFB66B', glow: '#FF7E00' },
    rose: { tile: '#6F1F49', glyph: '#FFA8E3', glow: '#FF6BBF' },
    teal: { tile: '#00535B', glyph: '#00F6FF', glow: '#00D6E7' },
    lime: { tile: '#344C00', glyph: '#BFEA6A', glow: '#92C600' },
    orchid: { tile: '#5D2769', glyph: '#FFB3FF', glow: '#EB7BFF' },
    fern: { tile: '#0D5107', glyph: '#96F28C', glow: '#4DD141' },
    olive: { tile: '#454A00', glyph: '#E4EC6E', glow: '#B9C200' },
    indigo: { tile: '#2D3A82', glyph: '#B3CFFF', glow: '#84A1FF' },
    cherry: { tile: '#701426', glyph: '#FFA3B3', glow: '#FF4D6A' },
    slate: { tile: '#384352', glyph: '#C6D9F3', glow: '#9AB3D4' },
  },
  // Lavender: the hues softened a touch, Home moved from coral to orchid so
  // the hub glow stays in the violet family.
  'lavender-day': {
    coral: { tile: '#F5DEFF', glyph: '#8851A0', glow: '#E2ABFB' },
    lilac: { tile: '#E8E2FF', glyph: '#6F5AB1', glow: '#C6B5FF' },
    mint: { tile: '#C9F4DF', glyph: '#007A52', glow: '#6DDDB0' },
    sun: { tile: '#F6E7C1', glyph: '#8C6500', glow: '#E5BF5F' },
    sky: { tile: '#CCECFF', glyph: '#0171B3', glow: '#7CCCFF' },
    peach: { tile: '#FFDFC9', glyph: '#A65108', glow: '#FFAD77' },
    rose: { tile: '#FFDAEB', glyph: '#A34674', glow: '#FFA2CC' },
    teal: { tile: '#C0F3F6', glyph: '#00818A', glow: '#46DCE3' },
    lime: { tile: '#E0EFC9', glyph: '#5A7801', glow: '#B2D277' },
    orchid: { tile: '#F8DDFE', glyph: '#8D4F9B', glow: '#E8AAF6' },
    fern: { tile: '#D5F1D1', glyph: '#377E31', glow: '#95D88E' },
    olive: { tile: '#ECEDCB', glyph: '#6A6F14', glow: '#CDD27A' },
    indigo: { tile: '#DBE7FF', glyph: '#5264B8', glow: '#A8BFFF' },
    cherry: { tile: '#FFD9DF', glyph: '#A2354A', glow: '#F59AAA' },
    slate: { tile: '#E2E8F1', glyph: '#5F6D7F', glow: '#B7C6D8' },
  },
  'lavender-night': {
    coral: { tile: '#4C3058', glyph: '#EFC5FF', glow: '#CC8EE8' },
    lilac: { tile: '#3E3561', glyph: '#D8CDFF', glow: '#AD99FC' },
    mint: { tile: '#004933', glyph: '#9AECC8', glow: '#33C694' },
    sun: { tile: '#4E3A00', glyph: '#F2D48E', glow: '#D0A424' },
    sky: { tile: '#134062', glyph: '#A2DFFF', glow: '#52B3FE' },
    peach: { tile: '#5C3012', glyph: '#FFC69D', glow: '#F08F4F' },
    rose: { tile: '#5B2B41', glyph: '#FFBEDE', glow: '#EE83B4' },
    teal: { tile: '#00484D', glyph: '#86EBF0', glow: '#00C5CE' },
    lime: { tile: '#344411', glyph: '#C9E39E', glow: '#96BA4E' },
    orchid: { tile: '#4E2F56', glyph: '#F4C4FF', glow: '#D28CE2' },
    fern: { tile: '#244720', glyph: '#B4E8AE', glow: '#73C16B' },
    olive: { tile: '#3D4012', glyph: '#DDE1A0', glow: '#AEB447' },
    indigo: { tile: '#2F3A65', glyph: '#C1D4FF', glow: '#8CA4FF' },
    cherry: { tile: '#5A2632', glyph: '#FFC0CB', glow: '#E57A8C' },
    slate: { tile: '#373E47', glyph: '#CDD9E8', glow: '#9CACC2' },
  },
  // Graphite (matte black, night only): the mock's own hues as bright glyphs
  // and edge light, each on a tile of the hue at 16% over the card. Hues the
  // mock did not show keep the Hearth night glow.
  graphite: {
    coral: { tile: '#412C2A', glyph: '#FF7A59', glow: '#FF7A59' },
    lilac: { tile: '#322F45', glyph: '#A08CFF', glow: '#A08CFF' },
    mint: { tile: '#273B32', glyph: '#59D98E', glow: '#59D98E' },
    sun: { tile: '#403829', glyph: '#F5C451', glow: '#F5C451' },
    sky: { tile: '#273345', glyph: '#5EA8FF', glow: '#5EA8FF' },
    peach: { tile: '#41322A', glyph: '#FF9F5A', glow: '#FF9F5A' },
    rose: { tile: '#412D38', glyph: '#FF7EB0', glow: '#FF7EB0' },
    teal: { tile: '#253A3F', glyph: '#4FD3DA', glow: '#4FD3DA' },
    lime: { tile: '#363D28', glyph: '#B8E34F', glow: '#B8E34F' },
    orchid: { tile: '#3A2F45', glyph: '#D58BFF', glow: '#D58BFF' },
    fern: { tile: '#2D3B2B', glyph: '#7FDB62', glow: '#7FDB62' },
    olive: { tile: '#223939', glyph: '#3CCFB4', glow: '#3CCFB4' },
    indigo: { tile: '#2A2D45', glyph: '#7083FF', glow: '#7083FF' },
    cherry: { tile: '#3F252D', glyph: '#F0506E', glow: '#F0506E' },
    slate: { tile: '#2E3038', glyph: '#8A96AE', glow: '#8A96AE' },
  },
};

/**
 * Glow strength per scheme: louder on the dark ground, softer on paper, none
 * on e-paper. Sorbet runs louder because its glow carries the aura too.
 */
export const SECTION_GLOW_OPACITY: Record<HueScheme, number> = {
  dark: 0.42,
  light: 0.3,
  ink: 0,
  'sorbet-day': 0.85,
  'sorbet-night': 0.6,
  'lavender-day': 0.85,
  'lavender-night': 0.6,
  // Graphite keeps the night glow until its edge light lands (theme kit step).
  graphite: 0.42,
};

/**
 * One fixed colour wash painted under a theme's section glow, the same on
 * every section: an elliptical radial gradient from `color` at its centre
 * to transparent at `fade` (0..1 of the radius). Positions and radii are
 * fractions of the glow band (both apps paint it 420px tall).
 */
export interface GlowAuraLayer {
  color: string;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  fade: number;
}

/** Sorbet's aura: pink top-left, aqua near the middle, lemon lower left. Lavender's: lilac, ice blue, pink opal. */
export const GLOW_AURA: Partial<Record<HueScheme, readonly GlowAuraLayer[]>> = {
  'sorbet-day': [
    { color: '#FFBDE1', cx: 0, cy: 0, rx: 0.75, ry: 0.6, fade: 0.75 },
    { color: '#96F2E6', cx: 0.45, cy: 0.18, rx: 0.7, ry: 0.55, fade: 0.75 },
    { color: '#FFEB9D', cx: 0.15, cy: 0.6, rx: 0.6, ry: 0.4, fade: 0.8 },
  ],
  'sorbet-night': [
    { color: '#84345F', cx: 0, cy: 0, rx: 0.75, ry: 0.6, fade: 0.75 },
    { color: '#00655C', cx: 0.45, cy: 0.18, rx: 0.7, ry: 0.55, fade: 0.75 },
    { color: '#53347E', cx: 0.15, cy: 0.6, rx: 0.6, ry: 0.4, fade: 0.8 },
  ],
  'lavender-day': [
    { color: '#E4D6FF', cx: 0, cy: 0, rx: 0.75, ry: 0.6, fade: 0.75 },
    { color: '#C4ECFF', cx: 0.45, cy: 0.18, rx: 0.7, ry: 0.55, fade: 0.75 },
    { color: '#FFDCF2', cx: 0.15, cy: 0.6, rx: 0.6, ry: 0.4, fade: 0.8 },
  ],
  'lavender-night': [
    { color: '#503975', cx: 0, cy: 0, rx: 0.75, ry: 0.6, fade: 0.75 },
    { color: '#0D4768', cx: 0.45, cy: 0.18, rx: 0.7, ry: 0.55, fade: 0.75 },
    { color: '#542C51', cx: 0.15, cy: 0.6, rx: 0.6, ry: 0.4, fade: 0.8 },
  ],
};

/**
 * Which hue each section (sections.ts id) wears. Home is the hub and wears
 * coral; a module's section names its hue in its manifest; Settings wears
 * slate, the quiet one.
 */
export const SECTION_HUE_BY_SECTION: Readonly<Record<string, SectionHue>> = {
  home: 'coral',
  ...Object.fromEntries(ALL_MANIFESTS.flatMap((m) => (m.section ? [[m.id, m.section.hue]] : []))),
  profile: 'slate',
};

/** A section's hue; anything unknown wears slate, the quiet one. */
export function sectionHue(sectionId: string): SectionHue {
  return SECTION_HUE_BY_SECTION[sectionId] ?? 'slate';
}

/**
 * The fixed hue each Settings menu row wears on its leading tile, so the
 * menu reads in colour like the rest of the app. Section rows in Settings
 * wear their section's own hue (sectionHue); these cover the rows that are
 * not sections. Keys are the settings-registry menu keys of both apps.
 */
export const SETTINGS_MENU_HUES: Readonly<Record<string, NamedHue>> = {
  // The Settings tabs (settings-layout.ts), in the web's left column.
  you: 'rose',
  house: 'lilac',
  tiles: 'orchid',
  connected: 'fern',
  // The menu keys from before the tabs.
  global: 'indigo',
  modules: 'orchid',
  users: 'lilac',
  appearance: 'rose',
  notifications: 'coral',
  integrations: 'sun',
  connectors: 'fern',
  about: 'sky',
  'whats-new': 'mint',
  server: 'teal',
};

/** A Settings menu row's hue; anything unknown wears slate. */
export function settingsMenuHue(key: string): NamedHue {
  return SETTINGS_MENU_HUES[key] ?? 'slate';
}

/** A section's tile, glyph and glow colours for one colour scheme. */
export function sectionHueSwatch(sectionId: string, scheme: HueScheme): SectionHueSwatch {
  return hueSwatch(sectionHue(sectionId), scheme);
}

/** One hue's swatch for a scheme (the e-paper scheme wears the shared grey, Sorbet its own set). */
export function hueSwatch(hue: SectionHue, scheme: HueScheme): SectionHueSwatch {
  if (scheme === 'ink') return INK_HUE_SWATCH;
  if (isCustomHue(hue)) return customHueSwatch(hue, scheme);
  return isHueSetId(scheme) ? HUE_SETS[scheme][hue] : SECTION_HUES[hue][scheme];
}

type Tone = { l: number; c: number };

/**
 * Lightness and chroma (OKLCH) of each part of a swatch, per scheme: the
 * averages of the curated hues (slate aside), so a custom colour sits at the
 * same depth as its neighbours and only its hue angle is its own.
 */
const CUSTOM_HUE_TONES: Record<ColorScheme | HueSetId, { tile: Tone; glyph: Tone; glow: Tone }> = {
  light: { tile: { l: 0.944, c: 0.037 }, glyph: { l: 0.503, c: 0.143 }, glow: { l: 0.77, c: 0.16 } },
  dark: { tile: { l: 0.309, c: 0.069 }, glyph: { l: 0.845, c: 0.12 }, glow: { l: 0.77, c: 0.16 } },
  'sorbet-day': { tile: { l: 0.892, c: 0.082 }, glyph: { l: 0.542, c: 0.169 }, glow: { l: 0.802, c: 0.159 } },
  'sorbet-night': { tile: { l: 0.383, c: 0.108 }, glyph: { l: 0.859, c: 0.13 }, glow: { l: 0.747, c: 0.179 } },
  'lavender-day': { tile: { l: 0.928, c: 0.047 }, glyph: { l: 0.527, c: 0.126 }, glow: { l: 0.816, c: 0.116 } },
  'lavender-night': { tile: { l: 0.359, c: 0.074 }, glyph: { l: 0.877, c: 0.085 }, glow: { l: 0.738, c: 0.139 } },
  graphite: { tile: { l: 0.326, c: 0.034 }, glyph: { l: 0.76, c: 0.16 }, glow: { l: 0.76, c: 0.16 } },
};

/**
 * The swatch for a module's own colour: its hue angle at the scheme's usual
 * lightness and chroma. A greyish colour stays greyish (its chroma scales the
 * targets down), and every shade is pulled into the sRGB gamut.
 */
export function customHueSwatch(hex: CustomHue, scheme: ColorScheme | HueSetId): SectionHueSwatch {
  const base = toOklch(hex);
  const h = base?.h ?? 0;
  const scale = Math.min(1, (base?.c ?? 0) / 0.12);
  const tones = CUSTOM_HUE_TONES[scheme];
  const shade = (t: Tone) => (formatHex(clampChroma({ mode: 'oklch', l: t.l, c: t.c * scale, h }, 'oklch')) ?? hex).toUpperCase();
  return { tile: shade(tones.tile), glyph: shade(tones.glyph), glow: shade(tones.glow) };
}

/**
 * Marker sketch night ("Punchy dark", Hearth section 10.4): the deep fill a
 * small one-section card wears, with the hue's bright glow as the block
 * behind it. Big lists and cards that mix sections stay quiet plum
 * (SKETCH_NIGHT_QUIET_FILL). Hand-picked so no section reads washed out:
 * a mix of the glow into the dark ground looked grey on the pale hues.
 */
/** No browns: yellow fills plum (its block stays yellow); orange, coral and olive are kept vivid so they never go muddy. */
export const SKETCH_NIGHT_FILL: Record<NamedHue, string> = {
  coral: '#B0213F',
  lilac: '#3F2F86',
  mint: '#0D5C48',
  sun: '#3D2146',
  sky: '#1C4A8A',
  peach: '#C2410C',
  rose: '#7D2150',
  teal: '#0D5458',
  lime: '#2E6A12',
  orchid: '#5F2273',
  fern: '#22541A',
  olive: '#2F6B1F',
  indigo: '#2A3488',
  cherry: '#9F1239',
  slate: '#363D4D',
};

/** Marker sketch night: big lists and mixed cards. Plum, Guy's pick over indigo ("a bit loud"), near-black and navy. */
export const SKETCH_NIGHT_QUIET_FILL = '#3D2146';

/** A hue's Marker sketch night card fill; a module's own colour gets its angle at the curated fills' depth. */
export function sketchNightFill(hue: SectionHue): string {
  if (!isCustomHue(hue)) return SKETCH_NIGHT_FILL[hue];
  const base = toOklch(hue);
  // Dark yellows and oranges read as brown ("no ugly browns", Guy): those fill plum and keep their colour in the block.
  if (base && (base.c ?? 0) > 0.04 && (base.h ?? 0) >= 45 && (base.h ?? 0) <= 115) return SKETCH_NIGHT_QUIET_FILL;
  const scale = Math.min(1, (base?.c ?? 0) / 0.12);
  return (formatHex(clampChroma({ mode: 'oklch', l: 0.36, c: 0.1 * scale, h: base?.h ?? 0 }, 'oklch')) ?? hue).toUpperCase();
}

/** Every custom colour a module manifest picks, for surfaces that list the hues up front (the web's hue CSS). */
export function customSectionHues(): CustomHue[] {
  return [...new Set(Object.values(SECTION_HUE_BY_SECTION).filter(isCustomHue))];
}
