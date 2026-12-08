// The pure half of the Pop sticker (components/sticker.tsx): its style from
// its look. Plain data in and out, so it is tested without a renderer.
import type { ViewStyle } from 'react-native';
import { popDropShadow, popTone, softDropShadow, type PopDrop, type PopStickerTone } from '@homeup/core';

/** What a sticker looks like. Every field is optional; the defaults are a white pill with an ink outline and an `m` drop. */
export interface StickerLook {
  /** The fill. Default white. */
  fill?: string;
  /** The hard drop: a size from core `POP_DROPS`, a [right, down] pair, or 'none'. Default 'm'. */
  drop?: PopDrop;
  /** The outline width. Default 2.5 (Pop's line); 0 for no outline. */
  line?: number;
  /** The outline colour. Default the `tone`'s ink (`POP_STICKER_TONES.ink`). */
  ink?: string;
  /** The drop's colour, if it is not the tone's. */
  dropColor?: string;
  /** Which colours the drop takes by day and night (core `POP_STICKER_TONES`). Default 'ink'. */
  tone?: PopStickerTone;
  /** The corners: 'pill' (default), 'none', a radius, or a style with per-corner radii. */
  shape?: 'pill' | 'none' | number | ViewStyle;
  /**
   * How the drop is drawn: 'hard' (Pop: an ink outline and a hard offset
   * drop) or 'soft' (Graphite: no outline unless `line` is given, and the
   * soft drop of the same size, core SOFT_DROPS). Default: the theme kit's
   * `sticker`, through useStickerStyle.
   */
  kind?: 'hard' | 'soft';
}

/** Pop's outline width, in dp (the same as `SKETCH_LINE`). */
const LINE = 2.5;

/** A sticker's style. Pure, so it is tested without a renderer. */
export function stickerStyle(look: StickerLook, night: boolean | undefined): ViewStyle {
  if (look.kind === 'soft') return softStickerStyle(look);
  const outline = popTone('ink', !!night);
  const ink = look.ink ?? outline;
  const dropColor = look.dropColor ?? (look.tone ? popTone(look.tone, !!night) : (look.ink ?? outline));
  const line = look.line ?? LINE;
  const shape = look.shape ?? 'pill';
  const corners: ViewStyle = shape === 'pill' ? { borderRadius: 999 } : shape === 'none' ? {} : typeof shape === 'number' ? { borderRadius: shape } : shape;
  return {
    ...(line > 0 ? { borderWidth: line, borderColor: ink } : null),
    ...corners,
    ...(look.fill !== undefined ? { backgroundColor: look.fill } : null),
    boxShadow: popDropShadow(look.drop ?? 'm', dropColor),
  };
}

/** A soft sticker: the fill, the corners, an outline only when asked for, and a soft drop. */
function softStickerStyle(look: StickerLook): ViewStyle {
  const shape = look.shape ?? 'pill';
  const corners: ViewStyle = shape === 'pill' ? { borderRadius: 999 } : shape === 'none' ? {} : typeof shape === 'number' ? { borderRadius: shape } : shape;
  return {
    ...(look.line && look.ink ? { borderWidth: look.line, borderColor: look.ink } : null),
    ...corners,
    ...(look.fill !== undefined ? { backgroundColor: look.fill } : null),
    boxShadow: softDropShadow(look.drop ?? 'm'),
  };
}
