// Pop stickers (Hearth section 10.5 and 8.2): an ink outline, a fill and one
// hard drop. The drop sizes and the colours a sticker takes by day and night
// live here once, so the phone (`Sticker` in @homeup/ui) and the web (the
// `--pop-drop-*` variables in globals.css) read the same numbers. A theme
// that changes how stickers look changes this file, not each screen.
import { POP_LOOKS, type PopLook } from './pop-look';

/**
 * The named drops, as [right, down] in px. These are the only sizes a hard
 * drop has (Guy's pick "standard sizes", 2026-12-23): Hearth names `m` for a
 * sticker and `xl` for a card, and `in` is a sticker that sits pressed in,
 * such as the open tab. A new theme sets these and no part has its own.
 */
export const POP_DROPS = {
  in: [1, 1],
  s: [2, 3],
  m: [3, 4],
  l: [4, 5],
  xl: [5, 6],
  xxl: [6, 7],
} as const satisfies Record<string, readonly [number, number]>;

export type PopDropSize = keyof typeof POP_DROPS;
/** A drop: a named size, or none (a sticker that lies flat). */
export type PopDrop = PopDropSize | 'none';

/** The [right, down] offset of a drop, or null for none. */
export function popDropOffset(drop: PopDrop): readonly [number, number] | null {
  return drop === 'none' ? null : POP_DROPS[drop];
}

/** A hard shadow as a `boxShadow` value ("3px 4px 0px 0px #161616"). A sticker takes a named drop (popDropShadow). */
export function hardDropOf(right: number, down: number, color: string): string {
  return `${right}px ${down}px 0px 0px ${color}`;
}

/**
 * A drop as a `boxShadow` value, or 'none'. `scale` is for a sticker drawn
 * bigger or smaller than its own size (the roof badge that flies into a
 * sheet), so its drop keeps its share of it.
 */
export function popDropShadow(drop: PopDrop, color: string, scale = 1): string {
  const offset = popDropOffset(drop);
  return offset ? hardDropOf(offset[0] * scale, offset[1] * scale, color) : 'none';
}

/**
 * The colours a sticker's outline and drop take, both roles of the look
 * (pop-look.ts). `ink` is the outline colour. `glow` is the drop of a sticker
 * that floats over the page: ink by day and pink at night, as the tab bar,
 * the + button's menu and the Costs tiles wear.
 */
export type PopStickerTone = 'ink' | 'glow';
const TONES: readonly PopStickerTone[] = ['ink', 'glow'];

/** The colour of a tone in a look. */
export function popTone(tone: PopStickerTone, look: PopLook = POP_LOOKS.day): string {
  return look[tone];
}

/**
 * The tones as CSS custom properties for the web, one block per look:
 * `--pop-tone-ink` and `--pop-tone-glow`. A sticker rule reads
 * `var(--pop-drop-m) 0 0 var(--pop-tone-glow)`, so night needs no rule of its own.
 */
export function popToneCssVars(look: PopLook = POP_LOOKS.day): string {
  return TONES.map((t) => `--pop-tone-${t}:${popTone(t, look)}`).join(';');
}

/**
 * A tab that is a sticker (it holds an icon or numbers): its outline, corners
 * and the gap to its neighbours, in px. The picked one is filled with the
 * page's accent, wears the `in` drop and sits this far down the way it would
 * sink (Guy's pick "two shapes", 2026-12-23). Tabs of plain words are the
 * joined bar, SegmentedControl.
 */
export const STICKER_TAB = { line: 2, radius: 14, gap: 8, picked: [2, 3] } as const;

/** STICKER_TAB as CSS custom properties for the web. */
export function stickerTabCssVars(): string {
  const T = STICKER_TAB;
  return `--sticker-tab-line:${T.line}px;--sticker-tab-radius:${T.radius}px;--sticker-tab-gap:${T.gap}px;--sticker-tab-in-x:${T.picked[0]}px;--sticker-tab-in-y:${T.picked[1]}px`;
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
