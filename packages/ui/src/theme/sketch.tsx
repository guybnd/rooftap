// Marker sketch (Hearth section 10.4) on the phone: the hand-drawn box, the
// native twin of web's `[data-theme^="marker"]` rules in globals.css. Shared
// components ask for it here, so no screen checks the theme.
//
// A big box (Card, ListGroup, Now card) drops a hard 6x7 block in the glow
// of the section its rows' leading tiles wear: each LeadingTile inside
// registers its hue with the nearest box. Tiles from more than one section
// make the block plain ink; no tile at all falls back to the screen's own
// section. At night a one-section box with a single tiled row is filled deep
// in its hue (core SKETCH_NIGHT_FILL); lists and mixed boxes stay the
// theme's plum card. Corners come in four uneven shapes, picked per box.
import * as React from 'react';
import type { ViewStyle } from 'react-native';
import { hueSwatch, sectionHue, sketchNightFill, type SectionHue } from '@homeup/core';
import { useSectionId } from '../components/section-glow';
import { useThemeMaterial } from './theme-provider';

/** Ink outline width, in dp. */
export const SKETCH_LINE = 2.5;

const BOX_CORNERS: readonly (readonly [number, number, number, number])[] = [
  [24, 14, 28, 12],
  [12, 26, 14, 24],
  [30, 10, 18, 14],
  [14, 22, 30, 10],
];

function corners([tl, tr, br, bl]: readonly [number, number, number, number]): ViewStyle {
  return { borderTopLeftRadius: tl, borderTopRightRadius: tr, borderBottomRightRadius: br, borderBottomLeftRadius: bl };
}

function seedIndex(seed: string, n: number): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return Math.abs(h) % n;
}

/** One of the four box shapes, stable for a seed. */
export function sketchCorners(seed: string): ViewStyle {
  return corners(BOX_CORNERS[seedIndex(seed, BOX_CORNERS.length)]);
}

/** Small boxes (chips, tiles, panels, fields): one gentler uneven shape. */
export const SKETCH_SMALL_CORNERS: ViewStyle = corners([18, 12, 20, 10]);
/** Pill-like controls (buttons, fields, segmented controls). */
export const SKETCH_PILL_CORNERS: ViewStyle = corners([22, 12, 20, 14]);

interface SketchGroup {
  register: (key: string, hue: SectionHue) => () => void;
}

const SketchGroupContext = React.createContext<SketchGroup | null>(null);

/** LeadingTile's half: tell the nearest sketch box which section this row wears. */
export function useRegisterSketchHue(hue: SectionHue): void {
  const group = React.useContext(SketchGroupContext);
  const key = React.useId();
  React.useEffect(() => group?.register(key, hue), [group, key, hue]);
}

/**
 * A big box's sketch style plus the provider its tiles register through.
 * `style` is undefined off the sketch themes; wrap children in `Group`
 * either way (it renders them as they are when there is nothing to collect).
 */
export function useSketchBox(): { style: ViewStyle | undefined; Group: React.ComponentType<{ children?: React.ReactNode }> } {
  const material = useThemeMaterial();
  const pageSection = useSectionId();
  const seed = React.useId();
  const [hues, setHues] = React.useState<ReadonlyMap<string, SectionHue>>(() => new Map());
  const group = React.useMemo<SketchGroup>(
    () => ({
      register: (key, hue) => {
        setHues((m) => {
          if (m.get(key) === hue) return m;
          const next = new Map(m);
          next.set(key, hue);
          return next;
        });
        return () =>
          setHues((m) => {
            if (!m.has(key)) return m;
            const next = new Map(m);
            next.delete(key);
            return next;
          });
      },
    }),
    []
  );
  const Group = React.useMemo(
    () =>
      function SketchGroupProvider({ children }: { children?: React.ReactNode }) {
        return <SketchGroupContext.Provider value={group}>{children}</SketchGroupContext.Provider>;
      },
    [group]
  );
  if (!material.sketch) return { style: undefined, Group };
  const distinct = [...new Set(hues.values())];
  const only = distinct.length === 1 ? distinct[0] : null;
  const block = distinct.length > 1 ? material.ink : hueSwatch(only ?? sectionHue(pageSection ?? 'home'), material.scheme).glow;
  const night = material.statusBarStyle === 'light';
  const style: ViewStyle = {
    borderWidth: SKETCH_LINE,
    borderColor: material.ink,
    ...sketchCorners(seed),
    boxShadow: `6px 7px 0px 0px ${block}`,
    ...(night && only && hues.size === 1 ? { backgroundColor: sketchNightFill(only) } : null),
  };
  return { style, Group };
}

/** Marker sketch's heading face, for a title set in a type step rather than `font-heading`. */
export const SKETCH_HEADING_FACE = { fontFamily: 'ShantellSans_700Bold' } as const;
/** Money keeps the straight heading face under Marker sketch (rule 3). */
export const SKETCH_MONEY_FACE = { fontFamily: 'BricolageGrotesque_700Bold' } as const;

/** SKETCH_HEADING_FACE under Marker sketch, else undefined. */
export function useSketchHeading(): typeof SKETCH_HEADING_FACE | undefined {
  return useThemeMaterial().sketch ? SKETCH_HEADING_FACE : undefined;
}

/** A small box: ink outline, gentle corners and a small ink drop. Undefined off the sketch themes. */
export function useSketchSmall(): ViewStyle | undefined {
  const material = useThemeMaterial();
  if (!material.sketch) return undefined;
  return { borderWidth: SKETCH_LINE, borderColor: material.ink, ...SKETCH_SMALL_CORNERS, boxShadow: `3px 4px 0px 0px ${material.ink}` };
}

/**
 * A quiet control (outline button, field, segmented control): outlined, on
 * the theme's quiet surface, with a 3x4 ink drop that collapses on press.
 * Undefined off the sketch themes.
 */
export function useSketchControl(pressed = false, drop = true): ViewStyle | undefined {
  const material = useThemeMaterial();
  if (!material.sketch) return undefined;
  return {
    borderWidth: SKETCH_LINE,
    borderColor: material.ink,
    backgroundColor: material.sketchSurface,
    ...SKETCH_PILL_CORNERS,
    boxShadow: drop && !pressed ? `3px 4px 0px 0px ${material.ink}` : 'none',
    transform: drop && pressed ? [{ translateX: 3 }, { translateY: 4 }] : undefined,
  };
}
