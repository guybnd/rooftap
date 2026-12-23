// Hearth v2 (H2, line-item anatomy): the leading tile. A rounded square in a
// section's identity hue (core section-hues.ts) holding that section's glyph:
// the one place, with the glow, a section hue may appear. Feed rows, Spaces
// and item sheets lead with it so a mixed list reads by section at a glance.
import * as React from 'react';
import { View, type ViewProps, type ViewStyle } from 'react-native';
import { POP_BLOBS, edgeTileShadow, hardDropOf, hueSwatch, popBlobIndex, popKeywordIcon, popTile, sectionHue, usePopKeywords, type PopKeywordIcon, type SectionHue, POP_LOOKS, type LeadingTileSize } from '@homeup/core';
import { cn } from '../lib/cn';
import { useThemeMaterial } from '../theme/theme-provider';
import { usePopBlock, usePopPage, useRegisterSketchHue } from '../theme/sketch';
import { useSectionId } from './section-glow';
import { boxLine } from '../lib/ink-line';
import { cornersOf } from '../lib/pop-drop';
import { stickerStyle } from '../lib/sticker-style';
import { cacheByKey } from '../lib/key-cache';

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
  const icon = text ? keywordIconOf(text) : null;
  return (icon && keywordGlyph(icon)) || null;
}

// A title's keyword is the same every draw: scan the keyword list once per title.
const keywordIconOf = cacheByKey((text: string) => popKeywordIcon(text), 1000);

/** A tile's box and corner radius for a size, e.g. for a layer drawn over it. */
export function leadingTileShape(size: LeadingTileSize = 'lg'): { size: number; radius: number } {
  return { size: SIZES[size].box, radius: SIZES[size].radius };
}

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
  /** Under the edge light (Graphite) the tile wears its hue as a ring and a glow: a row's tile ('tick', default) or the Now card's ('art'). */
  glow?: 'tick' | 'art';
  /** The row's title: under Pop a keyword in it (the dentist, the bins) swaps the glyph for its picture. */
  keyword?: string | null;
  /** A line of its own in place of the theme's (a tile already in the bar). */
  line?: { width: number; color: string };
}

export function LeadingTile({ sectionId, hue, Icon, size = 'lg', keyword, glow = 'tick', line, className, style, ...props }: LeadingTileProps) {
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
  const { look } = material;
  const block = usePopBlock();
  const popBase = material.pop ? popTile(tileHue, look) : null;
  const pop = popBase && look.dark && block ? { ...popBase, tile: look.ink, glyph: block } : popBase;
  const ink = look.ink;
  // The sticker's style depends only on these, so it is built once, not on every draw of every row.
  const popFill = pop ? pop.tile : null;
  const { sketch: sketchLook, ink: sketchInk } = material;
  const sketch = React.useMemo(
    () =>
      popFill !== null
        ? stickerStyle({ fill: popFill, line: 2, ink, drop: 's', shape: blobCorners(popBlobIndex(tileHue), dims.box) }, look)
        : sketchLook
        ? {
            ...stickerStyle(
              {
                ink: sketchInk,
                drop: 'none',
                shape: { borderTopLeftRadius: dims.radius, borderTopRightRadius: dims.radius * 2.4, borderBottomRightRadius: dims.radius * 0.9, borderBottomLeftRadius: dims.radius * 2.2 },
              },
              POP_LOOKS.day
            ),
            // Marker sketch's own short lip, not a Pop sticker's drop.
            boxShadow: hardDropOf(0, 2, sketchInk),
            transform: [{ rotate: '-3deg' }],
          }
        : null,
    [popFill, ink, tileHue, dims, look, sketchLook, sketchInk]
  );
  // Graphite (theme kit `glow: 'edge'`): a ring and a glow in the tile's own hue (core GRAPHITE_GLOW.tile).
  const edgeOn = material.kit.glow === 'edge';
  const edge = React.useMemo(() => (edgeOn ? { boxShadow: edgeTileShadow(swatch.glyph, glow) } : null), [edgeOn, swatch.glyph, glow]);
  const base = React.useMemo(() => ({ width: dims.box, height: dims.box, borderRadius: dims.radius, backgroundColor: swatch.tile }), [dims, swatch.tile]);
  return (
    <View
      className={cn('shrink-0 items-center justify-center', className)}
      style={[base, sketch, edge, line && boxLine(line.width, line.color, cornersOf({ ...base, ...sketch }) as ViewStyle), style]}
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
  return blobCornersOf(`${index}:${box}`);
}
const blobCornersOf = cacheByKey((key: string) => {
  const [index, box] = key.split(':').map(Number);
  const [h, v] = POP_BLOBS[index].split('/').map((part) => part.trim().split(/\s+/).map((p) => parseFloat(p) / 100));
  const r = (i: number) => ((h[i] + v[i]) / 2) * box;
  return { borderTopLeftRadius: r(0), borderTopRightRadius: r(1), borderBottomRightRadius: r(2), borderBottomLeftRadius: r(3) };
}, 200);

/** One small keyword picture after a row title, for rows with no leading tile (Pop only). */
export function PopKeywordMark({ text, size = 17 }: { text: string | null | undefined; size?: number }) {
  const Glyph = usePopKeywordGlyph(text);
  const page = usePopPage();
  if (!Glyph) return null;
  return <Glyph size={size} color={page.tints.keywordMark} />;
}
