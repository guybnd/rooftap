// Pop press (Hearth §8.2): a sticker sinks onto its hard shadow. A box
// shadow cannot stay put while its box moves, so a sticker that sinks draws
// the shadow on a layer of its own (the drop) under its face. These helpers
// read a sticker's style and take it apart: the drop, the face that is
// painted over it, and the box that keeps the layout.
//
// The drop layer is a see-through box where the sticker rests, carrying the
// same `boxShadow`: a shadow is only painted outside its box, so nothing
// lies under the face to show through it while a page fades in or out.
//
// Plain data in and out, so the split is tested without a renderer.

/** A style object as these helpers read it (a flattened React Native style). */
export type PlainStyle = Readonly<Record<string, unknown>>;

/**
 * Flattens a style prop (objects in nested arrays) into one object. An entry
 * with no keys of its own is kept apart, by identity: NativeWind's `vars()`
 * hands out such objects and looks them up as they are, so merging one away
 * would drop the colours it carries.
 */
export function flattenKeeping(style: unknown): { flat: Record<string, unknown>; kept: object[] } {
  const flat: Record<string, unknown> = {};
  const kept: object[] = [];
  const walk = (entry: unknown): void => {
    if (!entry || typeof entry !== 'object') return;
    if (Array.isArray(entry)) {
      entry.forEach(walk);
      return;
    }
    const keys = Object.keys(entry);
    if (keys.length === 0) kept.push(entry);
    else Object.assign(flat, entry);
  };
  walk(style);
  return { flat, kept };
}

/** A hard shadow: how far it drops and its colour. */
export interface PopDropSpec {
  dx: number;
  dy: number;
  color: string;
}

const HARD_SHADOW = /^\s*(-?\d+(?:\.\d+)?)px\s+(-?\d+(?:\.\d+)?)px\s+0(?:px)?\s+0(?:px)?\s+(\S.*?)\s*$/;

/**
 * Reads a `boxShadow` string as one hard shadow ("3px 4px 0px 0px #161616").
 * Null for anything else: no shadow, a blurred or spread one, or several.
 */
export function parseHardShadow(boxShadow: unknown): PopDropSpec | null {
  if (typeof boxShadow !== 'string') return null;
  const m = HARD_SHADOW.exec(boxShadow);
  if (!m) return null;
  const color = m[3];
  // Several shadows: a comma outside a colour's brackets.
  if (/,(?![^(]*\))/.test(color)) return null;
  const dx = Number(m[1]);
  const dy = Number(m[2]);
  if (dx === 0 && dy === 0) return null;
  return { dx, dy, color };
}

/** The `boxShadow` of a drop, as the sticker's own style wrote it. */
export function hardShadow(drop: PopDropSpec): string {
  return `${drop.dx}px ${drop.dy}px 0px 0px ${drop.color}`;
}

const RADIUS_KEYS = ['borderRadius', 'borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius'] as const;
/** What a face paints: its fill and its outline. The outline's width stays on the box too, so the content keeps its inset. */
const PAINT_KEYS = ['backgroundColor', 'borderColor', 'borderStyle', 'outlineColor', 'outlineOffset', 'outlineStyle', 'outlineWidth'] as const;

/** The corner radii of a style, as their own style. */
export function cornersOf(style: PlainStyle | null | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!style) return out;
  for (const key of RADIUS_KEYS) if (style[key] !== undefined) out[key] = style[key];
  return out;
}

export interface PopStickerParts {
  /** The hard shadow, or null when the style has none to sink onto. */
  drop: PopDropSpec | null;
  /** Fill, outline and corners: what is painted over the drop. */
  face: Record<string, unknown>;
  /** The corners alone, for the drop layer. */
  corners: Record<string, unknown>;
  /** Everything else (size, padding, margins, the outline's width), with the paint cleared. */
  box: Record<string, unknown>;
  /** The outline's width, which the layers reach out by to cover it. */
  outline: number;
}

/**
 * Takes a sticker's flattened style apart for a pressable that keeps its own
 * box (its size and layout come from its classes): the box paints nothing,
 * and the drop and the face are drawn as two layers inside it.
 */
export function splitSticker(style: PlainStyle | null | undefined): PopStickerParts {
  const drop = parseHardShadow(style?.boxShadow);
  const corners = cornersOf(style);
  const face: Record<string, unknown> = { ...corners };
  const box: Record<string, unknown> = {};
  const outline = typeof style?.borderWidth === 'number' ? style.borderWidth : 0;
  if (style) {
    for (const [key, value] of Object.entries(style)) {
      if (key === 'boxShadow') continue;
      if ((PAINT_KEYS as readonly string[]).includes(key)) face[key] = value;
      else box[key] = value;
    }
  }
  face.borderWidth = outline;
  box.backgroundColor = 'transparent';
  box.borderColor = 'transparent';
  box.boxShadow = 'none';
  return { drop, face, corners, box, outline };
}

/**
 * Takes a sticker's style apart for a box that is wrapped: the wrapper keeps
 * the place, the drop sits under the face, and the face keeps the whole
 * style but its shadow.
 */
export function splitBox(style: PlainStyle | null | undefined): { drop: PopDropSpec | null; face: Record<string, unknown>; corners: Record<string, unknown> } {
  const drop = parseHardShadow(style?.boxShadow);
  const face: Record<string, unknown> = { ...(style ?? {}) };
  if (drop) face.boxShadow = 'none';
  return { drop, face, corners: cornersOf(style) };
}
