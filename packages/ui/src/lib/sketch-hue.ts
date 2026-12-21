// LeadingTile tells the nearest sketch box which section hue it wears
// (theme/sketch.tsx useRegisterSketchHue). Only the sketch looks (Marker and
// Pop) read those hues, so off them a tile registers nothing. Plain data in
// and out, so it is tested without a renderer.

/** What a box offers its tiles: register a hue under a key, and an undo. */
export interface SketchHueRegistry<H> {
  register: (key: string, hue: H) => () => void;
}

/** Registers `hue` with `group` under a sketch look; returns the undo, or nothing when there is nothing to do. */
export function registerSketchHue<H>(sketch: boolean, group: SketchHueRegistry<H> | null | undefined, key: string, hue: H): (() => void) | undefined {
  if (!sketch || !group) return undefined;
  return group.register(key, hue);
}
