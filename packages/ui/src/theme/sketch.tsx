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
import { POP_CARD_CORNERS, POP_INK, hueSwatch, popPage, popTile, popTints, sectionHue, sketchNightFill, type PopPage, type PopTints, type SectionHue } from '@homeup/core';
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
  if (material.pop) {
    // Pop: one tile, one section: the card wears its tile colour. A list or
    // a mixed card is white with the page colour's shadow.
    const distinctPop = [...new Set(hues.values())];
    const single = hues.size === 1 ? popTile(distinctPop[0]) : null;
    const page = popPage(sectionHue(pageSection ?? 'home'));
    return {
      style: {
        borderWidth: SKETCH_LINE,
        borderColor: POP_INK,
        ...POP_CORNERS,
        backgroundColor: single ? single.cardFill : '#FFFFFF',
        boxShadow: `5px 6px 0px 0px ${single ? single.cardShadow : page.page}`,
      },
      Group,
    };
  }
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

/** Pop's comic card corners (core POP_CARD_CORNERS; RN takes one radius per corner). */
export const POP_CORNERS: ViewStyle = corners([POP_CARD_CORNERS.h[0], POP_CARD_CORNERS.h[1], POP_CARD_CORNERS.h[2], POP_CARD_CORNERS.h[3]]);
/** Pop's field corners. */
export const POP_FIELD_CORNERS: ViewStyle = corners([16, 20, 14, 22]);

/** The page set and tints for the screen's section under Pop (core pop-theme.ts). */
export function usePopPage(): PopPage & { tints: PopTints } {
  const section = useSectionId();
  return React.useMemo(() => {
    const page = popPage(sectionHue(section ?? 'home'));
    return { ...page, tints: popTints(page) };
  }, [section]);
}

/**
 * Pop for virtualised lists, whose groups are framed row by row
 * (groupFrameClass): each row casts the right edge of the group's hard
 * page-colour shadow, and the last row its bottom too, so the group reads as
 * one Pop card. Undefined outside Pop.
 */
export function usePopGroupFrame(): (pos: 'first' | 'middle' | 'last' | 'only') => ViewStyle | undefined {
  const material = useThemeMaterial();
  const page = usePopPage();
  return React.useCallback(
    (pos) => {
      if (!material.pop) return undefined;
      const end = pos === 'last' || pos === 'only';
      return { boxShadow: end ? `5px 6px 0px 0px ${page.page}` : `5px 0px 0px 0px ${page.page}` };
    },
    [material.pop, page.page]
  );
}

/** Pop's lettering face. */
export const POP_FACE = { fontFamily: 'ArchivoBlack_400Regular' } as const;

/**
 * A Pop sticker: a pill outlined in ink, filled `fill`, a 3dp ring in its own
 * colour and a hard ink drop. While pressed it tilts about 4 degrees and the
 * drop shortens (still motion keeps it straight).
 */
export function popSticker(fill: string, pressed: boolean, still = false): ViewStyle {
  return {
    borderWidth: SKETCH_LINE,
    borderColor: POP_INK,
    borderRadius: 999,
    backgroundColor: fill,
    boxShadow: pressed ? `0px 0px 0px 3px ${fill}, 1px 2px 0px 3px rgba(22, 22, 22, 0.9)` : `0px 0px 0px 3px ${fill}, 3px 5px 0px 3px rgba(22, 22, 22, 0.9)`,
    transform: pressed ? (still ? [{ translateY: 2 }] : [{ translateX: 2 }, { translateY: 3 }, { rotate: '-4deg' }]) : undefined,
  };
}

/** Marker sketch's heading face, for a title set in a type step rather than `font-heading`. */
export const SKETCH_HEADING_FACE = { fontFamily: 'ShantellSans_700Bold' } as const;
/** Money keeps the straight heading face under Marker sketch (rule 3). */
export const SKETCH_MONEY_FACE = { fontFamily: 'BricolageGrotesque_700Bold' } as const;

/** SKETCH_HEADING_FACE under Marker sketch, else undefined. */
export function useSketchHeading(): { fontFamily: string } | undefined {
  const material = useThemeMaterial();
  return material.pop ? POP_FACE : material.sketch ? SKETCH_HEADING_FACE : undefined;
}

/** A small box: ink outline, gentle corners and a small ink drop. Undefined off the sketch themes. */
export function useSketchSmall(): ViewStyle | undefined {
  const material = useThemeMaterial();
  const page = usePopPage();
  if (!material.sketch) return undefined;
  if (material.pop) return { borderWidth: SKETCH_LINE, borderColor: POP_INK, ...POP_CORNERS, backgroundColor: '#FFFFFF', boxShadow: `5px 6px 0px 0px ${page.page}` };
  return { borderWidth: SKETCH_LINE, borderColor: material.ink, ...SKETCH_SMALL_CORNERS, boxShadow: `3px 4px 0px 0px ${material.ink}` };
}

/**
 * A quiet control (outline button, field, segmented control): outlined, on
 * the theme's quiet surface, with a 3x4 ink drop that collapses on press.
 * Undefined off the sketch themes.
 */
export function useSketchControl(pressed = false, drop = true): ViewStyle | undefined {
  const material = useThemeMaterial();
  const page = usePopPage();
  if (!material.sketch) return undefined;
  if (material.pop) {
    // Pop: fields wear a pale tint of the page's button colour and a hard ink drop.
    return {
      borderWidth: SKETCH_LINE,
      borderColor: POP_INK,
      backgroundColor: page.tints.fieldFill,
      ...POP_FIELD_CORNERS,
      boxShadow: `4px 5px 0px 0px ${POP_INK}`,
    };
  }
  return {
    borderWidth: SKETCH_LINE,
    borderColor: material.ink,
    backgroundColor: material.sketchSurface,
    ...SKETCH_PILL_CORNERS,
    boxShadow: drop && !pressed ? `3px 4px 0px 0px ${material.ink}` : 'none',
    transform: drop && pressed ? [{ translateX: 3 }, { translateY: 4 }] : undefined,
  };
}
