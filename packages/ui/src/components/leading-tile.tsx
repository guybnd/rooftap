// Hearth v2 (H2, line-item anatomy): the leading tile. A rounded square in a
// section's identity hue (core section-hues.ts) holding that section's glyph:
// the one place, with the glow, a section hue may appear. Feed rows, Spaces
// and item sheets lead with it so a mixed list reads by section at a glance.
import * as React from 'react';
import { View, type ViewProps } from 'react-native';
import { POP_BLOBS, POP_INK, VAPOR, hueSwatch, popBlobIndex, popKeywordIcon, popTile, sectionHue, usePopKeywords, type PopKeywordIcon, type SectionHue } from '@homeup/core';
import { cn } from '../lib/cn';
import { useThemeMaterial } from '../theme/theme-provider';
import { SKETCH_LINE, usePopBlock, usePopPage, useRegisterSketchHue } from '../theme/sketch';
import { useSectionId } from './section-glow';

export type LeadingTileIcon = React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

// Pop keyword pictures: the app registers its Phosphor icons here (packages/ui
// carries no icon set of its own), as it does for the row menu's glyph.
let keywordGlyph: ((icon: PopKeywordIcon) => LeadingTileIcon | undefined) | null = null;
export function setPopKeywordGlyph(resolve: (icon: PopKeywordIcon) => LeadingTileIcon | undefined) {
  keywordGlyph = resolve;
}
/** The registered keyword icon for a title under Pop, when this device shows them. */
export function usePopKeywordGlyph(text: string | null | undefined): LeadingTileIcon | null {
  const material = useThemeMaterial();
  const on = usePopKeywords();
  if (!material.pop || !on || !keywordGlyph) return null;
  const icon = popKeywordIcon(text);
  return (icon && keywordGlyph(icon)) || null;
}

export type LeadingTileSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

// lg is the feed row's 42px tile; xl heads an item sheet; xs is a strip of a
// set's tiles in the first-run picker.
const SIZES: Record<LeadingTileSize, { box: number; radius: number; icon: number }> = {
  xs: { box: 20, radius: 6, icon: 11 },
  sm: { box: 28, radius: 9, icon: 15 },
  md: { box: 36, radius: 11, icon: 18 },
  lg: { box: 42, radius: 13, icon: 20 },
  xl: { box: 56, radius: 17, icon: 26 },
};

export interface LeadingTileProps extends ViewProps {
  /** A sections.ts id. Defaults to the nearest SectionProvider's. */
  sectionId?: string;
  /** A hue to wear instead of a section's (Settings menu rows). Wins over sectionId. */
  hue?: SectionHue;
  Icon: LeadingTileIcon;
  size?: LeadingTileSize;
  /** The row's title: under Pop a keyword in it (the dentist, the bins) swaps the glyph for its picture. */
  keyword?: string | null;
}

export function LeadingTile({ sectionId, hue, Icon, size = 'lg', keyword, className, style, ...props }: LeadingTileProps) {
  const contextSection = useSectionId();
  const material = useThemeMaterial();
  const Glyph = usePopKeywordGlyph(keyword) ?? Icon;
  const tileHue = hue ?? sectionHue(sectionId ?? contextSection ?? 'home');
  // Marker sketch keeps the day tile at night: a bright sticker on the dark card, never a dark muddy square.
  const swatch = hueSwatch(tileHue, material.sketch ? 'light' : material.scheme);
  const dims = SIZES[size];
  // Marker sketch: the box this row sits in wears this hue as its block, and
  // the tile itself is outlined in ink and set a little crooked.
  useRegisterSketchHue(tileHue);
  // Pop: an organic blob per hue, pale fill, ink outline, a small ink drop,
  // and a deep glyph (ink on warm hues). Straight, never tilted.
  // Vapor (night): a tile in its night colour with an ink glyph; inside a
  // bright block it turns ink with its glyph in the block colour.
  const night = material.pop && material.scheme === 'dark';
  const block = usePopBlock();
  const popBase = material.pop ? popTile(tileHue, night) : null;
  const pop = popBase && night && block ? { ...popBase, tile: VAPOR.ink, glyph: block } : popBase;
  const ink = night ? VAPOR.ink : POP_INK;
  const sketch = pop
    ? {
        backgroundColor: pop.tile,
        borderWidth: 2,
        borderColor: ink,
        ...blobCorners(popBlobIndex(tileHue), dims.box),
        boxShadow: `2px 2px 0px 0px ${ink}`,
      }
    : material.sketch
    ? {
        borderWidth: SKETCH_LINE,
        borderColor: material.ink,
        borderTopLeftRadius: dims.radius,
        borderTopRightRadius: dims.radius * 2.4,
        borderBottomRightRadius: dims.radius * 0.9,
        borderBottomLeftRadius: dims.radius * 2.2,
        boxShadow: `0px 2px 0px 0px ${material.ink}`,
        transform: [{ rotate: '-3deg' }],
      }
    : null;
  return (
    <View
      className={cn('shrink-0 items-center justify-center', className)}
      style={[{ width: dims.box, height: dims.box, borderRadius: dims.radius, backgroundColor: swatch.tile }, sketch, style]}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      {...props}
    >
      <Glyph size={dims.icon} color={pop ? pop.glyph : swatch.glyph} strokeWidth={2.1} />
    </View>
  );
}

/**
 * A Pop blob (core POP_BLOBS, CSS `h1 h2 h3 h4 / v1 v2 v3 v4` in %) as one
 * radius per corner: RN has no elliptical corners, so each corner takes the
 * mean of its two percentages.
 */
function blobCorners(index: number, box: number) {
  const [h, v] = POP_BLOBS[index].split('/').map((part) => part.trim().split(/\s+/).map((p) => parseFloat(p) / 100));
  const r = (i: number) => ((h[i] + v[i]) / 2) * box;
  return { borderTopLeftRadius: r(0), borderTopRightRadius: r(1), borderBottomRightRadius: r(2), borderBottomLeftRadius: r(3) };
}

/** One small keyword picture after a row title, for rows with no leading tile (Pop only). */
export function PopKeywordMark({ text, size = 17 }: { text: string | null | undefined; size?: number }) {
  const Glyph = usePopKeywordGlyph(text);
  const page = usePopPage();
  if (!Glyph) return null;
  return <Glyph size={size} color={page.tints.keywordMark} />;
}
