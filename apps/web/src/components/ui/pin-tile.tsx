"use client";

// A pinned file (HOUP-1138, Guy's extra 6 of Dec 23 2026): its type's picture
// over its name, in its type's colour. Phone twin, with the same numbers:
// PinTile in @homeup/ui.
import type { ComponentProps } from "react";
import { isPopTheme, popTile, type SectionHue } from "@homeup/core";
import { useTheme } from "@/components/theme-provider";
import { stickerAttrs } from "@/components/ui/sticker";
import { usePopLook } from "@/hooks/use-pop-look";
import { cn } from "@/lib/utils";

export interface PinTileProps extends Omit<ComponentProps<"button">, "name" | "children"> {
  name: string;
  hue: SectionHue;
  Icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

export function PinTile({ name, hue, Icon, className, ...props }: PinTileProps) {
  const look = usePopLook();
  const pop = isPopTheme(useTheme().theme);
  const paint = pop ? popTile(hue, look) : null;
  return (
    <button
      type="button"
      data-hue={hue}
      aria-label={`${name}, pinned`}
      {...props}
      {...stickerAttrs(
        { dropColor: paint?.cardShadow },
        cn("grid min-w-0 select-none gap-[5px] rounded-[15px_18px_14px_17px] px-2.5 py-[9px] text-left text-[13.5px] font-semibold leading-[18px] [-webkit-touch-callout:none]", !pop && "text-foreground", className),
        paint ? { backgroundColor: paint.cardFill, color: look.ink, border: `2.5px solid ${look.ink}` } : { backgroundColor: "var(--hue-tile)" },
      )}
    >
      <span style={paint ? undefined : { color: "var(--hue-glyph)" }}>
        <Icon className="size-[19px]" strokeWidth={2.1} />
      </span>
      <span className="truncate">{name}</span>
    </button>
  );
}
