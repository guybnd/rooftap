// The web's one Pop sticker, the twin of the phone's `Sticker` (@homeup/ui
// components/sticker.tsx). It wears `.pop-press` (globals.css), which draws
// the hard drop at a size from core `POP_DROPS` and sinks the sticker onto
// it on press. A screen picks the size and the drop colour here and never
// writes a box-shadow of its own.
import type { CSSProperties } from "react";
import type { PopDropSize } from "@homeup/core";
import { cn } from "@/lib/utils";

export interface StickerLook {
  /** A size from core POP_DROPS. Default m (3x4). */
  drop?: PopDropSize;
  /** The drop colour. Default the theme's drop ink (--pop-drop-ink). */
  dropColor?: string;
}

/** The class, data attribute and style that make an element a sticker. */
export function stickerAttrs(look: StickerLook, className?: string, style?: CSSProperties) {
  return {
    className: cn(className, "pop-press"),
    "data-drop": look.drop && look.drop !== "m" ? look.drop : undefined,
    style: (look.dropColor ? { ...style, "--press-drop": look.dropColor } : style) as CSSProperties | undefined,
  };
}
