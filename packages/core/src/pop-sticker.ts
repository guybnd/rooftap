// Pop stickers (Hearth section 10.5 and 8.2): an ink outline, a fill and one
// hard drop. The drop sizes and the colours a sticker takes by day and night
// live here once, so the phone (`Sticker` in @homeup/ui) and the web (the
// `--pop-drop-*` variables in globals.css) read the same numbers. A theme
// that changes how stickers look changes this file, not each screen.
import { POP_INK, VAPOR } from './pop-theme';

/**
 * The named drops, as [right, down] in px. Hearth names `m` for a sticker and
 * `xl` for a card; the others are what the app wears today. A sticker that
 * needs a size not in this list passes the pair itself, and that is a smell:
 * snap it to a name when its look is next changed.
 */
export const POP_DROPS = {
  s: [2, 3],
  m: [3, 4],
  l: [4, 5],
  xl: [5, 6],
  xxl: [6, 7],
} as const satisfies Record<string, readonly [number, number]>;

export type PopDropSize = keyof typeof POP_DROPS;
/** A drop: a named size, an explicit [right, down] pair, or none (a sticker that lies flat). */
export type PopDrop = PopDropSize | readonly [number, number] | 'none';

/** The [right, down] offset of a drop, or null for none. */
export function popDropOffset(drop: PopDrop): readonly [number, number] | null {
  if (drop === 'none') return null;
  const pair = typeof drop === 'string' ? POP_DROPS[drop] : drop;
  return pair[0] === 0 && pair[1] === 0 ? null : pair;
}

/** A drop as a `boxShadow` value ("3px 4px 0px 0px #161616"), or 'none'. */
export function popDropShadow(drop: PopDrop, color: string): string {
  const offset = popDropOffset(drop);
  return offset ? `${offset[0]}px ${offset[1]}px 0px 0px ${color}` : 'none';
}

/**
 * The colours a sticker's outline and drop take. `ink` is the outline colour
 * by day and night. `glow` drops the same ink by day and Vapor pink at night,
 * as the tab bar, the + button's menu and the Costs tiles do.
 */
export const POP_STICKER_TONES = {
  ink: { day: POP_INK, night: VAPOR.ink },
  glow: { day: POP_INK, night: VAPOR.pink },
} as const;
export type PopStickerTone = keyof typeof POP_STICKER_TONES;

/** The colour of a tone in this scheme. */
export function popTone(tone: PopStickerTone, night: boolean): string {
  return night ? POP_STICKER_TONES[tone].night : POP_STICKER_TONES[tone].day;
}

/**
 * The tones as CSS custom properties for the web, one block per scheme:
 * `--pop-tone-ink` and `--pop-tone-glow`. A sticker rule reads
 * `var(--pop-drop-m) 0 0 var(--pop-tone-glow)`, so night needs no rule of its own.
 */
export function popToneCssVars(night: boolean): string {
  return (Object.keys(POP_STICKER_TONES) as PopStickerTone[]).map((t) => `--pop-tone-${t}:${popTone(t, night)}`).join(';');
}

/**
 * The drop sizes as CSS custom properties for the web: `--pop-drop-m:3px 4px`
 * for a shadow, and `--pop-drop-m-x` / `-y` for the press that moves by it.
 */
export function popDropCssVars(): string {
  return (Object.keys(POP_DROPS) as PopDropSize[])
    .map((k) => {
      const [dx, dy] = POP_DROPS[k];
      return `--pop-drop-${k}:${dx}px ${dy}px;--pop-drop-${k}-x:${dx}px;--pop-drop-${k}-y:${dy}px`;
    })
    .join(';');
}
