// A box's ink line, drawn so it costs a phone almost nothing (HOUP-1047).
//
// Android draws a rounded border by cutting the canvas to the box's outer
// shape first. Its graphics layer can cut to a box whose corners are all the
// same, but not to Pop's uneven ones: it paints a full-size mask of the box
// on the processor and sends it to the graphics chip again on every frame the
// box is drawn. An outline pulled in by its own width covers the same pixels
// and is stroked with no cut.
//
// The border stays, see-through, so the content keeps its inset and children
// are still clipped inside the line. The web and iPhones keep the plain
// border. Every box with uneven corners takes its line from `boxLine`
// (uneven-corners.test.ts). It must be a View: a text field goes through
// `fieldLine`.
//
// A hard drop on a layer of its own (`boxDrop`) has the same trouble: Android
// cuts the box out of its `boxShadow`. There the layer moves to where the drop
// lies and strokes a band just inside its edge, wide enough for all of the drop
// that shows. It stays see-through inside, as a shadow is, so little lies
// under the face to show through while a page fades.
import type { ViewStyle } from 'react-native';
import { hardShadow, type PopDropSpec } from './pop-drop';
import { OUTLINE_PIXELS_PER_DP } from './ink-line-device';

/** Android draws an outline this many pixels further in than asked (React Native's OutlineDrawable, `gapBetweenPaths`). */
const OUTLINE_PULL_PX = 0.8;

const CORNERS = ['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius'] as const;

const radii = (style: ViewStyle) => CORNERS.map((key) => style[key] ?? style.borderRadius ?? 0);

/** Whether a style's four corners are not all the same. */
export function hasUnevenCorners(style: ViewStyle): boolean {
  const [first, ...rest] = radii(style);
  return rest.some((r) => r !== first);
}

/** An Android outline that covers `width` dp just inside the box's edge. */
const insideOutline = (width: number, color: string, pixelsPerDp: number): ViewStyle => ({
  outlineStyle: 'solid',
  outlineWidth: width,
  outlineColor: color,
  outlineOffset: OUTLINE_PULL_PX / pixelsPerDp - width,
});

/**
 * The corners and the ink line of a box, `width` dp wide, just inside its edge.
 * A later style can't recolour it with `borderColor`: call this again with the
 * new colour. `pixelsPerDp` null draws the plain border (a dashed line needs it).
 */
export function boxLine(width: number, color: string, corners: ViewStyle, pixelsPerDp: number | null = OUTLINE_PIXELS_PER_DP): ViewStyle {
  if (pixelsPerDp === null || !hasUnevenCorners(corners)) return { borderWidth: width, borderColor: color, ...corners };
  return { borderWidth: width, borderColor: 'transparent', ...insideOutline(width, color, pixelsPerDp), ...corners };
}

/**
 * A style for a text field: a line from `boxLine` as a plain border again.
 * Android draws no outline on a TextInput, so the field would lose its line.
 * `Input` runs every style it gets through this.
 */
export function fieldLine<T>(style: T): T {
  if (Array.isArray(style)) return style.map(fieldLine) as T;
  if (!style || typeof style !== 'object' || !('outlineOffset' in style)) return style;
  const { outlineColor, outlineWidth: _width, outlineStyle: _style, outlineOffset: _offset, ...rest } = style as ViewStyle;
  return { ...rest, borderColor: outlineColor } as T;
}

/**
 * The look of a drop's own layer. The layer is absolute and as large as the
 * box: `reach` on all four sides (0, or less for a layer that reaches out over
 * its parent's border). This style goes after its place. `pixelsPerDp` null
 * draws the plain shadow, for a box that rests half see-through.
 */
export function boxDrop(drop: PopDropSpec, corners: ViewStyle, reach = 0, pixelsPerDp: number | null = OUTLINE_PIXELS_PER_DP): ViewStyle {
  const { dx, dy, color } = drop;
  // The drop shows as far in from its edge as it is offset. Half as much again covers a face that springs past its rest.
  const band = Math.hypot(dx, dy) * 1.5 + 1;
  const fits = Math.min(...radii(corners).map(Number)) >= band / 2;
  if (pixelsPerDp === null || !hasUnevenCorners(corners) || !fits) return { ...corners, boxShadow: hardShadow(drop) };
  return { ...corners, left: reach + dx, top: reach + dy, right: reach - dx, bottom: reach - dy, ...insideOutline(band, color, pixelsPerDp) };
}
