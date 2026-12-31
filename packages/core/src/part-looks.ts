// The tones and sizes of the shared parts, once for web and phone (HOUP-1083).
// A new tone or size is one row here, and both apps' part has it. The web part
// is in apps/web/src/components/ui, the phone part in packages/ui.
//
// A row holds Tailwind classes that mean the same on both. `box` colours the
// part and `text` its letters: a phone's letters do not take their colour from
// the box around them, so its part puts `text` on the letters. What only one
// platform has (hover, focus, an open menu) stays in that platform's part.
//
// apps/web/src/lib/part-looks.test.ts keeps such tables out of the parts.
import type { LeadingTileSize } from './ui-parts';

export interface PartTone {
  box: string;
  text: string;
}

export type ButtonTone = 'default' | 'outline' | 'secondary' | 'ghost' | 'destructive' | 'link';
export const BUTTON_TONES: Record<ButtonTone, PartTone> = {
  default: { box: 'bg-primary', text: 'text-primary-foreground' },
  outline: { box: 'border-border bg-background', text: 'text-foreground' },
  secondary: { box: 'bg-secondary', text: 'text-secondary-foreground' },
  ghost: { box: '', text: 'text-foreground' },
  destructive: { box: 'bg-destructive/10', text: 'text-destructive' },
  link: { box: '', text: 'text-primary' },
};

export type PillTone = 'default' | 'outline' | 'primary' | 'muted' | 'destructive';
export const PILL_TONES: Record<PillTone, PartTone> = {
  default: { box: 'border-transparent bg-secondary', text: 'text-secondary-foreground' },
  outline: { box: 'border-border bg-transparent', text: 'text-foreground' },
  primary: { box: 'border-transparent bg-primary/15', text: 'text-primary' },
  muted: { box: 'border-transparent bg-muted', text: 'text-muted-foreground' },
  destructive: { box: 'border-transparent bg-destructive/15', text: 'text-destructive' },
};

/** A pill's letters per size. */
export const PILL_TEXT_SIZES = { default: 'text-[0.7rem]', sm: 'text-[0.65rem]' } as const;

/** The number of a page's lede, when it is a status itself (Hearth 13.2). */
export const HERO_TONE_CLASS = {
  neutral: 'text-foreground',
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-destructive',
} as const;

/** The Now card's small line over its title. */
export const NOW_EYEBROW_CLASS = {
  muted: 'text-muted-foreground',
  warning: 'text-warning',
  danger: 'text-destructive',
} as const;

/** A stat that moved: spending up reads as a warning. */
export const STAT_TONE_CLASS = { up: 'text-warning', down: 'text-success' } as const;

/** The picked colour as a soft wash: the Ask row, a picked chip. Pop draws both as stickers. */
export const ACCENT_WASH: PartTone = { box: 'bg-primary/15', text: 'text-primary' };

/** A pick chip in px: sm among a sheet's controls, md as a page's filter (Health, Guy's pick, Dec 31). */
export const PICK_CHIP_SIZES = {
  sm: { height: 30, padX: 12, radius: 16, font: 13 },
  md: { height: 34, padX: 13, radius: 17, font: 13.5 },
} as const;
export type PickChipSize = keyof typeof PICK_CHIP_SIZES;

/** A list sunk into a sheet at night, between the page's ground and its panels (the Health sheet's mock). */
export const SHEET_WELL_NIGHT = '#25084A';

/** A property row by size: its box (the list item's own for md), and the words of its label. */
export const PROPERTY_ROW_SIZES = {
  md: { box: '', label: 'font-medium' },
  lg: { box: 'min-h-16 gap-3 px-[13px] py-[9px]', label: 'text-[15px] font-semibold' },
} as const satisfies Record<string, { box: string; label: string }>;

/** One segment of the pick-one switch. */
export const SEGMENT_SIZES = {
  sm: { box: 'px-2 py-1', text: 'text-xs' },
  md: { box: 'px-3 py-1.5', text: 'text-sm' },
} as const satisfies Record<string, PartTone>;

/** The picked segment. */
export const SEGMENT_TONES = {
  neutral: { box: 'bg-background shadow-sm', text: 'text-foreground' },
  accent: ACCENT_WASH,
} as const satisfies Record<string, PartTone>;

/**
 * A leading tile: its box, corner and glyph in px, and the same as classes. lg
 * is the feed row's tile, xl heads an item sheet, and xs is a strip of a set's
 * tiles in the first-run picker.
 */
export const LEADING_TILE_SIZES: Record<LeadingTileSize, { box: number; radius: number; icon: number; boxClass: string; iconClass: string }> = {
  xs: { box: 20, radius: 6, icon: 11, boxClass: 'size-5 rounded-[6px]', iconClass: 'size-[11px]' },
  sm: { box: 28, radius: 9, icon: 15, boxClass: 'size-7 rounded-[9px]', iconClass: 'size-[15px]' },
  md: { box: 36, radius: 11, icon: 18, boxClass: 'size-9 rounded-[11px]', iconClass: 'size-[18px]' },
  lg: { box: 42, radius: 13, icon: 20, boxClass: 'size-[42px] rounded-[13px]', iconClass: 'size-5' },
  xl: { box: 56, radius: 17, icon: 26, boxClass: 'size-14 rounded-[17px]', iconClass: 'size-[26px]' },
};

/** A tile's box and corner radius for a size, e.g. for a layer drawn over it. */
export function leadingTileShape(size: LeadingTileSize = 'lg'): { size: number; radius: number } {
  return { size: LEADING_TILE_SIZES[size].box, radius: LEADING_TILE_SIZES[size].radius };
}
