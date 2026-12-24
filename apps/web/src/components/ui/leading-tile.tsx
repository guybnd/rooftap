// Hearth v2 (H2, line-item anatomy): the leading tile — web twin of
// packages/ui's LeadingTile. A rounded square in a section's identity hue
// holding that section's glyph; with the section glow, the only place a
// section hue may appear. Colours come from `data-hue` (lib/section-hue-css.ts).
import { useCallback } from "react";
import { LEADING_TILE_SIZES, popKeywordIcon, sectionHue, springCss, TICKED_TILE, type SectionHue, type LeadingTileSize } from "@homeup/core";
import { KeywordGlyph } from "@/components/pop/keyword-glyph";
import { prefersStillMotion } from "@/lib/still-motion";
import { cn } from "@/lib/utils";

export function LeadingTile({
  sectionId,
  hue,
  Icon,
  size = "lg",
  className,
  keyword,
}: {
  /** A sections.ts id. */
  sectionId?: string;
  /** A hue to wear instead of a section's (Settings menu rows). Wins over sectionId. */
  hue?: SectionHue;
  Icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  size?: LeadingTileSize;
  className?: string;
  /** The row's title: under Pop a keyword in it (the dentist, the bins) swaps the glyph for its picture. */
  keyword?: string | null;
}) {
  const dims = LEADING_TILE_SIZES[size];
  const kw = popKeywordIcon(keyword);
  return (
    <span
      aria-hidden
      data-hue={hue ?? sectionHue(sectionId ?? "home")}
      className={cn("hue-tile inline-flex shrink-0 items-center justify-center", dims.boxClass, className)}
    >
      <Icon className={cn(dims.iconClass, kw && "kw-base")} strokeWidth={2.1} />
      {kw && <KeywordGlyph icon={kw} className={dims.iconClass} />}
    </span>
  );
}

const TICK_IN = springCss(TICKED_TILE.spring);

/** The tile of a ticked row: the picked colour and a tick, in the shape the row's tile has. It pops in. Phone twin: TickedTile in @homeup/ui. */
export function TickedTile({ hue, Icon, size = "md" }: { hue: SectionHue; Icon: React.ComponentType<{ className?: string; strokeWidth?: number }>; size?: LeadingTileSize }) {
  const pop = useCallback((tile: HTMLSpanElement | null) => {
    if (tile && !prefersStillMotion()) tile.animate?.({ scale: [String(TICKED_TILE.from), "1"] }, { duration: TICK_IN.ms, easing: TICK_IN.easing });
  }, []);
  return (
    <span ref={pop} className="inline-flex shrink-0">
      <LeadingTile hue={hue} Icon={Icon} size={size} className="ticked-tile" />
    </span>
  );
}
