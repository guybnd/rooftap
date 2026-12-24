// Ten colours that a person can give a thing of theirs (HOUP-1127, HOUP-1196):
// a folder, a drop place, a tile in a picker. `tilePaint` gives the fill, the
// drop, the ink and the text for the theme on screen. The numbers come from the
// pick page (Guy's picks look C and icon A, Dec 23 2026).
import { hueSwatch, type HueScheme, type NamedHue } from './section-hues';
import { popSpring, type PopSpring } from './pop-motion';
import { popPick, type PopLook, type PopPair } from './pop-look';

/** The ten colours, in the order the picker shows them. */
export const TILE_COLOURS = ['pink', 'red', 'orange', 'lemon', 'lime', 'mint', 'cyan', 'blue', 'lavender', 'grey'] as const;
export type TileColour = (typeof TILE_COLOURS)[number];

interface TileTone {
  /** What a screen reader calls it. */
  label: string;
  /** The front of what wears it, and its card. */
  fill: PopPair;
  /** The back, and its card's drop. */
  drop: PopPair;
  /** The shared hue a theme without a Pop look draws it in. */
  hue: NamedHue;
}

/**
 * A person's own colours. They stay out of a look's `blocks`: every section
 * wears the nearest block, so five more there would repaint the whole app.
 */
export const TILE_TONES: Readonly<Record<TileColour, TileTone>> = {
  pink: { label: 'Pink', fill: { day: '#FFBAD6', night: 'pink' }, drop: { day: '#865067', night: '#851958' }, hue: 'rose' },
  red: { label: 'Red', fill: { day: '#FF939F', night: '#FF6F83' }, drop: { day: '#7A2F38', night: '#7E1B30' }, hue: 'cherry' },
  orange: { label: 'Orange', fill: { day: '#FFC0A9', night: '#FFA45C' }, drop: { day: '#865A48', night: '#8A4310' }, hue: 'peach' },
  lemon: { label: 'Yellow', fill: { day: '#FCEA7F', night: 'lemon' }, drop: { day: '#8A7C12', night: '#8E8420' }, hue: 'sun' },
  lime: { label: 'Lime', fill: { day: '#D0F898', night: '#B4F25A' }, drop: { day: '#516F19', night: '#4B7312' }, hue: 'olive' },
  mint: { label: 'Mint', fill: { day: '#8EE6C2', night: 'mint' }, drop: { day: '#227357', night: '#007654' }, hue: 'mint' },
  cyan: { label: 'Light blue', fill: { day: '#B1D4FF', night: 'cyan' }, drop: { day: '#496587', night: '#006C7F' }, hue: 'sky' },
  blue: { label: 'Blue', fill: { day: '#A1B2FF', night: '#7F9BFF' }, drop: { day: '#4A5687', night: '#2A3F99' }, hue: 'indigo' },
  lavender: { label: 'Lavender', fill: { day: '#CECAFF', night: 'lavender' }, drop: { day: '#615D87', night: '#593788' }, hue: 'lilac' },
  grey: { label: 'Grey', fill: { day: '#D9DCE6', night: '#CFC4E8' }, drop: { day: '#5F6475', night: '#5B4C7C' }, hue: 'slate' },
};

export function isTileColour(value: string | null | undefined): value is TileColour {
  return !!value && (TILE_COLOURS as readonly string[]).includes(value);
}

export interface TilePaint {
  /** The front, and the card. */
  fill: string;
  /** The back, and the card's drop. */
  drop: string;
  /** Outlines and the picture. Too light for small text on some themes: use `text`. */
  ink: string;
  /** Text on the card, or null for the theme's own text colour. */
  text: string | null;
  paper: string;
}

/** A colour in the theme on screen: its Pop look, or the shared hue where the theme has none. */
export function tilePaint(colour: TileColour, theme: { look: PopLook | null; scheme: HueScheme }): TilePaint {
  const tone = TILE_TONES[colour];
  if (theme.look) {
    return { fill: popPick(theme.look, tone.fill), drop: popPick(theme.look, tone.drop), ink: theme.look.ink, text: theme.look.ink, paper: SHEET_PAPER };
  }
  const swatch = hueSwatch(tone.hue, theme.scheme);
  return { fill: swatch.tile, drop: swatch.tile, ink: swatch.glyph, text: null, paper: 'none' };
}

/** A sheet of paper, in a target or on its way there. */
export const SHEET_PAPER = '#FFFFFF';

/** The sheet a person picks a look in: its grid of pictures, and the jump of the thing drawn large. */
export const LOOK_PICKER = { across: 7, gap: 7, jump: popSpring(0.8, 0.45) as PopSpring, jumpFrom: 0.72 } as const;
