"use client";

// A small sticker in the theme's picked colour (30 px, one icon and one or two
// words): the folder sheet's Automatic switch, Documents' Tidy, the types and
// folders to pick from. `on={false}` draws it quiet: off, or not the one picked. Phone twin: PickChip in @homeup/ui.
import type { ComponentType, ReactNode } from "react";
import { ACCENT_WASH, isPopTheme, PICK_CHIP_SIZES, type PickChipSize } from "@homeup/core";
import { useTheme } from "@/components/theme-provider";
import { stickerAttrs } from "@/components/ui/sticker";
import { usePopLook } from "@/hooks/use-pop-look";
import { cn } from "@/lib/utils";

// The quiet tile by its colour token: under Pop a button with the bg-muted
// class turns into a full sticker (globals.css), and a sheet of those would shout.
export const QUIET_FILL = "bg-(--muted) text-foreground hover:bg-accent";

export function PickChip({
  Icon,
  glyph,
  label,
  onClick,
  on = true,
  role,
  hint,
  size = "sm",
}: {
  Icon?: ComponentType<{ className?: string }>;
  /** Another picture in front of the words, drawn in the chip's ink. */
  glyph?: (ink: string) => ReactNode;
  label: string;
  onClick: () => void;
  on?: boolean;
  /** What `on` says: a switch, or one of several to pick. Left out, a plain button. */
  role?: "switch" | "radio";
  /** What a press does, when the label does not say. */
  hint?: string;
  size?: PickChipSize;
}) {
  const look = usePopLook();
  const pop = isPopTheme(useTheme().theme);
  const box = "inline-flex shrink-0 items-center gap-1.5 font-semibold normal-case tracking-normal tabular-nums";
  const { height, padX, radius, font } = PICK_CHIP_SIZES[size];
  const px = { height, paddingInline: padX, borderRadius: radius, fontSize: font };
  const lit = on && pop;
  const fill = look.dark ? look.blocks[look.fixed.accent] : look.today;
  return (
    <button
      type="button"
      {...(role ? { role, "aria-checked": on } : null)}
      title={hint}
      onClick={onClick}
      {...(lit
        ? stickerAttrs({ drop: "s" }, box, { ...px, backgroundColor: fill, color: look.ink, border: `2px solid ${look.ink}` })
        : { className: cn(box, on ? [ACCENT_WASH.box, ACCENT_WASH.text] : QUIET_FILL), style: px })}
    >
      {Icon && <Icon aria-hidden className="size-3.5" />}
      {glyph?.(lit ? look.ink : "currentColor")}
      {label}
    </button>
  );
}
