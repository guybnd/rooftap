// Hearth v2 (H2, line-item anatomy): the leading tile — web twin of
// packages/ui's LeadingTile. A rounded square in a section's identity hue
// holding that section's glyph; with the section glow, the only place a
// section hue may appear. Colours come from `data-hue` (lib/section-hue-css.ts).
import { LEADING_TILE_SIZES, popKeywordIcon, sectionHue, type SectionHue, type LeadingTileSize } from "@homeup/core";
import { KeywordGlyph } from "@/components/pop/keyword-glyph";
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
