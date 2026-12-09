// Hearth v2 (H2, line-item anatomy): the leading tile — web twin of
// packages/ui's LeadingTile. A rounded square in a section's identity hue
// holding that section's glyph; with the section glow, the only place a
// section hue may appear. Colours come from `data-hue` (lib/section-hue-css.ts).
import { popKeywordIcon, sectionHue, type SectionHue } from "@homeup/core";
import { KeywordGlyph } from "@/components/pop/keyword-glyph";
import { cn } from "@/lib/utils";

export type LeadingTileSize = "xs" | "sm" | "md" | "lg" | "xl";

// lg is the feed row's 42px tile; xl heads an item sheet; xs is a strip of a
// set's tiles in the first-run picker.
const SIZE_CLASS: Record<LeadingTileSize, { box: string; icon: string }> = {
  xs: { box: "size-5 rounded-[6px]", icon: "size-[11px]" },
  sm: { box: "size-7 rounded-[9px]", icon: "size-[15px]" },
  md: { box: "size-9 rounded-[11px]", icon: "size-[18px]" },
  lg: { box: "size-[42px] rounded-[13px]", icon: "size-5" },
  xl: { box: "size-14 rounded-[17px]", icon: "size-[26px]" },
};

const SHAPES: Record<LeadingTileSize, { size: number; radius: number }> = {
  xs: { size: 20, radius: 6 },
  sm: { size: 28, radius: 9 },
  md: { size: 36, radius: 11 },
  lg: { size: 42, radius: 13 },
  xl: { size: 56, radius: 17 },
};

/** A tile's box and corner radius for a size, e.g. for a layer drawn over it. */
export function leadingTileShape(size: LeadingTileSize = "lg"): { size: number; radius: number } {
  return SHAPES[size];
}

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
  const dims = SIZE_CLASS[size];
  const kw = popKeywordIcon(keyword);
  return (
    <span
      aria-hidden
      data-hue={hue ?? sectionHue(sectionId ?? "home")}
      className={cn("hue-tile inline-flex shrink-0 items-center justify-center", dims.box, className)}
    >
      <Icon className={cn(dims.icon, kw && "kw-base")} strokeWidth={2.1} />
      {kw && <KeywordGlyph icon={kw} className={dims.icon} />}
    </span>
  );
}
