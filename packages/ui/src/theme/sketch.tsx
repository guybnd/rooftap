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
import { hexTriplet } from './resolve-color';
import { cacheByLook } from '../lib/key-cache';
import { View, type ViewStyle } from 'react-native';
import { vars } from 'nativewind';
import { POP_CARD_CORNERS, POP_LOOKS, hueSwatch, popCalm, popDeepShade, popMutedOn, popPage, popTile, popTints, sectionHue, sketchNightFill, type PopLook, type PopPage, type PopTints, type SectionHue, popDropShadow } from '@homeup/core';
import { useSectionId } from '../components/section-glow';
import { useThemeMaterial } from './theme-provider';
import { PopOnBlock, PopOnBlockContext } from './pop-ink';
import { boxLine } from '../lib/ink-line';
import { stickerStyle } from '../lib/sticker-style';
import { registerSketchHue } from '../lib/sketch-hue';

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
  /** A dark look: the bright block colour this box is filled with, or null for a panel. */
  block: () => string | null;
  /** The look that block belongs to: text inside takes its ink. Null for a panel. */
  blockLook: () => PopLook | null;
  setBlock: (fill: string | null, look: PopLook) => void;
  /** Pop: the fill this box is painted with (rows that slide cover the underlay with it). */
  fill: () => string | null;
  setFill: (fill: string | null) => void;
  subscribe: (listener: () => void) => () => void;
}

const SketchGroupContext = React.createContext<SketchGroup | null>(null);

/**
 * Vapor (Pop night): the bright block the nearest box is filled with, or
 * null. A tile inside a block turns ink with its glyph in the block colour.
 */
export function usePopBlock(): string | null {
  const group = React.useContext(SketchGroupContext);
  return React.useSyncExternalStore(
    group?.subscribe ?? noSubscribe,
    group?.block ?? noBlock,
    group?.block ?? noBlock
  );
}
/** Pop: the fill of the nearest box, or null off Pop or outside one. */
export function usePopBoxFill(): string | null {
  const group = React.useContext(SketchGroupContext);
  return React.useSyncExternalStore(group?.subscribe ?? noSubscribe, group?.fill ?? noBlock, group?.fill ?? noBlock);
}
const noSubscribe = () => () => {};
const noBlock = () => null;

/**
 * Pop: a sticker that paints its own fill inside a box (a white row on a
 * coloured tile). Rows that slide inside it cover their underlay with this
 * fill, and `bright` marks it as a light fill that takes ink text at night.
 */
export function PopFillScope({ fill, bright, children }: { fill: string; bright: boolean; children?: React.ReactNode }) {
  const { pop, look } = useThemeMaterial();
  const group = React.useMemo<SketchGroup>(
    () => ({
      block: () => (bright ? fill : null),
      blockLook: () => (bright ? look : null),
      fill: () => fill,
      setFill: () => {},
      setBlock: () => {},
      subscribe: () => () => {},
      register: () => () => {},
    }),
    [fill, bright, look]
  );
  // Off Pop (Graphite, Ember) the scope is nothing: a white fill here painted
  // every row that slides white under the theme's light text (HOUP-723).
  if (!pop) return <>{children}</>;
  return (
    <SketchGroupContext.Provider value={group}>
      <PopOnBlock look={bright ? look : null}>{children}</PopOnBlock>
    </SketchGroupContext.Provider>
  );
}

/** LeadingTile's half: tell the nearest sketch box which section this row wears. */
export function useRegisterSketchHue(hue: SectionHue): void {
  const group = React.useContext(SketchGroupContext);
  const { sketch } = useThemeMaterial();
  const key = React.useId();
  // Only the sketch looks (Marker, Pop) read the hues; elsewhere a register
  // only redrew the box around every tile for nothing.
  React.useEffect(() => registerSketchHue(sketch, group, key, hue), [sketch, group, key, hue]);
}

/**
 * A big box's sketch style plus the provider its tiles register through.
 * `style` is undefined off the sketch themes; wrap children in `Group`
 * either way (it renders them as they are when there is nothing to collect).
 */
export function useSketchBox(opts?: { rowSticker?: boolean; inherit?: boolean; main?: boolean; /** Pop: a list of details, always white, whatever tiles its rows wear (HOUP-934). */ plain?: boolean; rowFill?: string | null; /** Pop: a box in this colour whatever its tiles (Home's Now card under the today bar, HOUP-884). */ fill?: string | null; /** The box's own classes: `border-dashed` keeps a border that can be dashed. */ className?: string }): { style: ViewStyle | undefined; Group: React.ComponentType<{ children?: React.ReactNode }> } {
  const rowSticker = !!opts?.rowSticker;
  // An unframed group (a ListGroup with no border) draws no box of its own:
  // its rows keep the block and fill of the box around it.
  const inherit = !!opts?.inherit;
  // An outline (boxLine) would lie solid over a dashed border.
  const linePixels = /\bborder-dashed\b/.test(opts?.className ?? '') ? null : undefined;
  const parentBlock = usePopBlock();
  const parentFill = usePopBoxFill();
  const material = useThemeMaterial();
  const pageSection = useSectionId();
  const seed = React.useId();
  const [hues, setHues] = React.useState<ReadonlyMap<string, SectionHue>>(() => new Map());
  // Only a box whose look depends on its tiles keeps their hues in state: a
  // Pop row sticker, a plain list or a fixed-fill box ignores them, so a tile
  // registering there redrew the whole row once after mount for nothing.
  // The hues still land in a ref, so a theme switch that starts reading them
  // picks them up at once.
  const readsHues = material.sketch && !(material.pop && (rowSticker || !!opts?.plain || !!opts?.fill));
  const huesRef = React.useRef<Map<string, SectionHue>>(new Map());
  const readsRef = React.useRef(readsHues);
  // A layout effect, so a box that starts reading hues (a theme switch) never
  // paints a frame with the hues it kept from before.
  React.useLayoutEffect(() => {
    readsRef.current = readsHues;
    if (!readsHues) return;
    setHues((m) => (sameHues(m, huesRef.current) ? m : new Map(huesRef.current)));
  }, [readsHues]);
  const group = React.useMemo<SketchGroup>(() => {
    let block: string | null = null;
    let blockLook: PopLook | null = null;
    let fill: string | null = null;
    const listeners = new Set<() => void>();
    return {
      block: () => block,
      blockLook: () => blockLook,
      fill: () => fill,
      setFill: (next) => {
        if (next === fill) return;
        fill = next;
        listeners.forEach((l) => l());
      },
      setBlock: (next, look) => {
        const nextLook = next === null ? null : look;
        if (next === block && nextLook === blockLook) return;
        block = next;
        blockLook = nextLook;
        listeners.forEach((l) => l());
      },
      subscribe: (listener) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      register: (key, hue) => {
        huesRef.current.set(key, hue);
        if (readsRef.current)
          setHues((m) => {
            if (m.get(key) === hue) return m;
            const next = new Map(m);
            next.set(key, hue);
            return next;
          });
        return () => {
          huesRef.current.delete(key);
          if (readsRef.current)
            setHues((m) => {
              if (!m.has(key)) return m;
              const next = new Map(m);
              next.delete(key);
              return next;
            });
        };
      },
    };
  }, []);
  const Group = React.useMemo(
    () =>
      function SketchGroupProvider({ children }: { children?: React.ReactNode }) {
        // A bright Vapor block turns its text ink (pop-ink.tsx); a box nested
        // inside it (a row sticker) resets that for its own text.
        const blockLook = React.useSyncExternalStore(group.subscribe, group.blockLook, () => null);
        return (
          <SketchGroupContext.Provider value={group}>
            <PopOnBlock look={blockLook}>{children}</PopOnBlock>
          </SketchGroupContext.Provider>
        );
      },
    [group]
  );
  const look = material.pop ? material.look : POP_LOOKS.day;
  const popNight = look.dark;
  const distinctPop = [...new Set(hues.values())];
  // A Home row sticker is always white (a purple panel at night), whatever its tile.
  const fixed = material.pop && !rowSticker && opts?.fill ? opts.fill : null;
  const singlePop = fixed
    ? { cardFill: fixed, cardShadow: POP_LOOKS.day.ink }
    : material.pop && hues.size === 1 && !rowSticker && !opts?.plain ? popTile(distinctPop[0], look) : null;
  // Vapor: the screen's main card (opts.main) keeps its full colour; every
  // other block is 15% calmer, so one card leads (audit pick, Dec 5).
  const nightFill = singlePop ? (opts?.main || fixed ? singlePop.cardFill : popCalm(singlePop.cardFill)) : null;
  // A Home row sticker with a due fill (pick H) is a bright block at night: ink text.
  const rowFill = rowSticker && material.pop ? (opts?.rowFill ?? null) : null;
  const blockFill = inherit ? parentBlock : popNight && nightFill ? nightFill : popNight && rowFill ? rowFill : null;
  React.useEffect(() => group.setBlock(blockFill, look), [group, blockFill, look]);
  const ownFill = material.pop ? (rowSticker && rowFill ? rowFill : singlePop ? (popNight ? nightFill! : singlePop.cardFill) : look.panel) : null;
  // By day a coloured card or due row takes the darker coral letters.
  const onTile = !look.dark && !!(rowSticker ? rowFill : singlePop);
  const boxFill = inherit && material.pop ? (parentFill ?? ownFill) : ownFill;
  React.useEffect(() => group.setFill(boxFill), [group, boxFill]);
  // The style is memoised on what it reads, so a re-render hands the same
  // object down and the row frame context below it stays still.
  const hueKey = readsHues ? [...hues.values()].join('|') : '';
  const style = React.useMemo((): ViewStyle | undefined => {
    if (!material.sketch) return undefined;
    if (material.pop) {
      // Pop: one tile, one section: the card wears its tile colour. A list or
      // a mixed card is white with the page colour's shadow. Vapor (night): a
      // one-section card is a bright block with ink text; lists are purple
      // panels with white text and a pink shadow.
      const page = popPage(sectionHue(pageSection ?? 'home'), look);
      if (rowSticker) {
        // Home feed (Guy picked "Row stickers", Dec 5): each row its own
        // sticker, 2px ink outline, 16px corners, a 3x4 drop in the page colour.
        // A due fill (overdue or today, pick H, Dec 6) colours the sticker,
        // with a deep shade of that fill as its drop.
        const sticker: ViewStyle = {
          borderWidth: 2,
          borderColor: look.ink,
          borderRadius: 16,
          backgroundColor: rowFill ?? look.panel,
          // A shadow is its own colour or ink (audit pick, Dec 5).
          boxShadow: rowFill
            ? popDropShadow('m', popDeepShade(rowFill, look.ink))
            : popNight
              ? 'none'
              : popDropShadow('m', look.ink),
          overflow: 'hidden',
        };
        return (blockFill ? [sticker, popBlockText(look, blockFill)] : onTile ? [sticker, popTileText(look)] : sticker) as ViewStyle;
      }
      const box: ViewStyle = {
        ...boxLine(SKETCH_LINE, look.ink, POP_CORNERS, linePixels),
        backgroundColor: ownFill ?? look.panel,
        // A block drops a deep shade of its own fill; a white list an ink
        // drop; a night panel lies flat (audit pick, Dec 5: no other hues).
        boxShadow: singlePop
          ? `${popNight ? '6px 7px' : '5px 6px'} 0px 0px ${popNight ? popDeepShade(nightFill!, look.ink) : singlePop.cardShadow}`
          : popNight
            ? 'none'
            : popDropShadow('xl', look.ink),
      };
      // vars() returns an opaque object NativeWind looks up by identity: it must
      // ride as its own entry, never spread (a spread silently drops it).
      return (blockFill ? [box, popBlockText(look, blockFill)] : onTile ? [box, popTileText(look)] : box) as ViewStyle;
    }
    const distinct = [...new Set(hues.values())];
    // A list of details (plain) never wears its rows' one tile, under any sketch look (HOUP-934).
    const only = distinct.length === 1 && !opts?.plain ? distinct[0] : null;
    const block = distinct.length > 1 ? material.ink : hueSwatch(only ?? sectionHue(pageSection ?? 'home'), material.scheme).glow;
    const night = material.statusBarStyle === 'light';
    const style: ViewStyle = {
      ...boxLine(SKETCH_LINE, material.ink, sketchCorners(seed), linePixels),
      boxShadow: popDropShadow('xxl', block),
      ...(night && only ? { backgroundColor: sketchNightFill(only) } : null),
    };
    return style;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hues are read through hueKey
  }, [material, rowSticker, rowFill, blockFill, onTile, look, popNight, singlePop?.cardShadow, nightFill, ownFill, pageSection, hueKey, seed, opts?.plain, linePixels]);
  return { style, Group };
}

function sameHues(a: ReadonlyMap<string, SectionHue>, b: ReadonlyMap<string, SectionHue>): boolean {
  if (a.size !== b.size) return false;
  for (const [k, v] of a) if (b.get(k) !== v) return false;
  return true;
}

/** Pop's comic card corners (core POP_CARD_CORNERS; RN takes one radius per corner). */
export const POP_CORNERS: ViewStyle = corners([POP_CARD_CORNERS.h[0], POP_CARD_CORNERS.h[1], POP_CARD_CORNERS.h[2], POP_CARD_CORNERS.h[3]]);
/** Pop's field corners. */
export const POP_FIELD_CORNERS: ViewStyle = corners([16, 20, 14, 22]);

/** The page set and tints for the screen's section under Pop (core pop-theme.ts). */
export function usePopPage(): PopPage & { tints: PopTints } {
  const section = useSectionId();
  const material = useThemeMaterial();
  const look = material.pop ? material.look : POP_LOOKS.day;
  return React.useMemo(() => {
    const page = popPage(sectionHue(section ?? 'home'), look);
    return { ...page, tints: popTints(page) };
  }, [section, look]);
}

/** What sits on a dark look's bright block (`fill`): ink text, its secondary text the soft ink, and a recess a shade under the fill. */
const popBlockText = cacheByLook((look, fill): ViewStyle => {
  const ink = hexTriplet(look.ink);
  return vars({
    '--color-foreground': ink,
    '--color-card-foreground': ink,
    '--color-muted-foreground': hexTriplet(look.inkSoft),
    // The theme's own recess is near black: ink letters vanished on it.
    '--color-muted': hexTriplet(popMutedOn(fill, look.ink)),
    '--color-warning': ink,
    // Coloured text (eyebrows such as OVERDUE, links, "can make now") would
    // vanish on a bright block: it goes ink too, the colour stays in the chip.
    '--color-primary': ink,
    '--color-primary-text': ink,
    '--color-destructive': ink,
    '--color-success': ink,
    '--color-accent-foreground': ink,
  }) as ViewStyle;
});

/** What sits on a light look's card in its section's own colour: coral letters dark enough to read on it. */
const popTileText = cacheByLook((look): ViewStyle => vars({ '--color-primary-text': hexTriplet(look.linkOnTile ?? look.ink) }) as ViewStyle);

/** Pop's ink for this scheme: near-black by day, deep violet at night. */
export function usePopInk(): string {
  const material = useThemeMaterial();
  return (material.pop ? material.look : POP_LOOKS.day).ink;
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
      if (page.look.dark) return undefined;
      const color = page.look.ink;
      // Each row's edge drops 2px so it bridges the 2px divider under it,
      // which left notches where rows join (emulator audit, Dec 5).
      // The last slice keeps the 2px start too, so its drop meets the one
      // above it instead of leaving a notch at the divider (emulator, Dec 6).
      return { boxShadow: end ? `5px 2px 0px 0px ${color}, 5px 6px 0px 0px ${color}` : `5px 2px 0px 0px ${color}` };
    },
    [material.pop, page.look]
  );
}

/** Pop's lettering face. */
export const POP_FACE = { fontFamily: 'ArchivoBlack_400Regular' } as const;
/** The Pop Home header's "to do today" label (round 4 G, HOUP-883): Bricolage 800, -0.01em. Web: var(--font-heading) 800. */
export const POP_LABEL_FACE = { fontFamily: 'BricolageGrotesque_800ExtraBold', letterSpacing: -0.24 } as const;

/**
 * A Pop sticker: a pill outlined in ink, filled `fill`, on a hard ink drop.
 * It never draws a pressed look of its own: a sticker that is pressed is a
 * `PopPressable` (or `Sticker` with `onPress`), which sinks it onto the drop
 * and springs it back (Hearth 8.2).
 */
export function popSticker(fill: string, look: PopLook = POP_LOOKS.day, ink: string = look.ink): ViewStyle {
  return popStickerByKey(look, `${fill}|${ink}`);
}

// One object per fill and ink, so a sticker that draws again hands down the
// same style and the press under it skips its split (Pop batch 4).
const popStickerByKey = cacheByLook((look, key): ViewStyle => {
  const [fill, ink] = key.split('|');
  // No rim outside the outline: in the fill colour it read as a second halo
  // around the button (emulator audit, Dec 5). Outline and one hard drop.
  return stickerStyle({ fill, ink, dropColor: ink === look.ink ? look.stickerDrop : ink, drop: 'm' }, look);
}, 200);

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
export function useSketchSmall(pressable = true): ViewStyle | undefined {
  const material = useThemeMaterial();
  const page = usePopPage();
  if (!material.sketch) return undefined;
  // Pop (audit picks shadow A + press A): the drop is a deeper shade of the
  // card itself (ink under white), and an info tile you can't tap lies flat.
  if (material.pop && page.look.dark)
    return { ...boxLine(SKETCH_LINE, page.look.ink, POP_CORNERS), backgroundColor: page.look.panel, boxShadow: pressable ? popDropShadow('xxl', popDeepShade(page.look.panel, page.look.ink)) : 'none' };
  if (material.pop) return { ...boxLine(SKETCH_LINE, page.look.ink, POP_CORNERS), backgroundColor: page.look.panel, boxShadow: pressable ? popDropShadow('xl', page.look.ink) : 'none' };
  return { ...boxLine(SKETCH_LINE, material.ink, SKETCH_SMALL_CORNERS), boxShadow: popDropShadow('m', material.ink) };
}

/**
 * A quiet control (outline button, field, segmented control): outlined, on
 * the theme's quiet surface, with a 3x4 ink drop that collapses on press.
 * Undefined off the sketch themes.
 */
export function useSketchControl(pressed = false, drop = true): ViewStyle | undefined {
  const material = useThemeMaterial();
  const page = usePopPage();
  const onBlock = usePopBlock() !== null;
  if (!material.sketch) return undefined;
  if (material.pop && page.look.dark && onBlock) {
    // Vapor: a dark field on a bright block hides its text (Guy, Dec 5): it
    // goes white with ink text, as the chips on the block do.
    return {
      ...boxLine(SKETCH_LINE, page.look.ink, POP_FIELD_CORNERS),
      backgroundColor: page.look.onBlock,
      boxShadow: 'none',
    };
  }
  if (material.pop) {
    // Pop: fields wear a pale tint of the page's button colour, outlined and flat.
    return {
      ...boxLine(SKETCH_LINE, page.look.ink, POP_FIELD_CORNERS),
      backgroundColor: page.tints.fieldFill,
      // Shadow means press (audit pick, Dec 5): a field lies flat.
      boxShadow: 'none',
    };
  }
  return {
    ...boxLine(SKETCH_LINE, material.ink, SKETCH_PILL_CORNERS),
    backgroundColor: material.sketchSurface,
    boxShadow: drop && !pressed ? popDropShadow('m', material.ink) : 'none',
    transform: drop && pressed ? [{ translateX: 3 }, { translateY: 4 }] : [],
  };
}

/**
 * Pop: a small summary card (Home shortcut, KPI tile) is a flat panel in its
 * section's tile colour, ink outline, hard drop in a deeper shade. Picked,
 * the drop turns the page accent. At night it is a Vapor block with ink text.
 * Undefined off Pop.
 */
export function usePopSmallCard(section: string | undefined, selected = false, pressable = true): ViewStyle | undefined {
  const material = useThemeMaterial();
  const page = usePopPage();
  const sectionId = useSectionId();
  if (!material.pop) return undefined;
  const tile = popTile(sectionHue(section ?? sectionId ?? 'home'), page.look);
  const card: ViewStyle = {
    borderWidth: SKETCH_LINE,
    borderColor: page.look.ink,
    borderRadius: 16,
    // Night: calmer than the screen's main card (audit pick "night blocks" D).
    backgroundColor: page.look.dark ? popCalm(tile.cardFill) : tile.cardFill,
    // Shadow means press (audit pick, Dec 5): an info tile lies flat.
    boxShadow: pressable ? popDropShadow(selected ? 'xl' : 'l', selected ? page.accent : tile.cardShadow) : 'none',
  };
  // vars() is opaque (looked up by identity): its own entry, never spread.
  const letters = page.look.dark ? popBlockText(page.look, card.backgroundColor as string) : popTileText(page.look);
  return [card, letters] as unknown as ViewStyle;
}

/** Pop: a small round icon chip (a tip's glyph): ink ring on the section's tile colour, a small hard drop. Undefined off Pop. */
export function usePopIconChip(section?: string): ViewStyle | undefined {
  const material = useThemeMaterial();
  const page = usePopPage();
  const sectionId = useSectionId();
  if (!material.pop) return undefined;
  const ink = page.look.ink;
  const tile = popTile(sectionHue(section ?? sectionId ?? 'home'), page.look);
  return { borderWidth: 2, borderColor: ink, borderRadius: 999, backgroundColor: tile.tile, boxShadow: popDropShadow('s', ink) };
}

/**
 * A search or add row that holds its own icon and a bare Input: under the
 * sketch themes the whole row is the field (outline, fill, drop) with the
 * icon inside and room on both ends. Undefined off the sketch themes.
 */
export function useSearchPill(): ViewStyle | undefined {
  const control = useSketchControl(false, true);
  if (!control) return undefined;
  return { ...control, paddingHorizontal: 14, minHeight: 44, boxShadow: control.boxShadow === 'none' ? 'none' : String(control.boxShadow).replace(/^\d+px \d+px/, '3px 4px') };
}

/**
 * Pop chart colours: columns and bars are outlined in ink and filled in the
 * page colour (strong), its button tint (soft) or the page accent (the one
 * that matters now). Null off Pop, so charts keep their own classes.
 */
export function usePopChart(): { ink: string; strong: string; soft: string; accent: string; column: (fill: string) => ViewStyle } | null {
  const material = useThemeMaterial();
  const page = usePopPage();
  if (!material.pop) return null;
  const ink = page.look.ink;
  const strong = page.tints.chartStrong;
  return {
    ink,
    strong,
    soft: page.tints.chartSoft,
    accent: page.accent,
    column: (fill) => ({ backgroundColor: fill, borderWidth: 2, borderColor: ink, borderRadius: 4 }),
  };
}

/**
 * Pop: the rule between rows drawn by hand (a `border-t` on a row): 2px ink
 * by day, deep violet at night, like ListGroup's dividers. Undefined off Pop.
 */
export function usePopRowRule(): ViewStyle | undefined {
  const material = useThemeMaterial();
  if (!material.pop) return undefined;
  return { borderTopWidth: 2, borderColor: material.look.rule };
}

/**
 * Pop: a round tick box (a to-do's checkbox). Open: a thick outline, ink by
 * day and on a bright night block, white on a night panel (Guy's Tasks
 * shot, Dec 5: the circles vanished). Ticked: lime with an ink check.
 * Returns the style and the check colour, or undefined off Pop.
 */
export function usePopRoundCheck(): ((done: boolean) => { box: ViewStyle; check: string }) | undefined {
  const material = useThemeMaterial();
  // A filled row (PopOnBlock, e.g. Tasks' due fill at night) counts as a block too.
  const lettered = React.useContext(PopOnBlockContext) !== null;
  const onBlock = usePopBlock() !== null || lettered;
  if (!material.pop) return undefined;
  const { look } = material;
  const ink = look.ink;
  const line = onBlock ? ink : look.text;
  return (done) => ({
    box: { width: 22, height: 22, borderRadius: 11, borderWidth: 2.5, borderColor: done ? ink : line, backgroundColor: done ? look.ticked : 'transparent' },
    check: ink,
  });
}

/**
 * Pop (audit pick links A): a small action on a line ("Add all", "Review")
 * is an outline sticker with no shadow, never coral text that reads as a
 * warning. Undefined off Pop.
 */
export function usePopGhostSticker(): ViewStyle | undefined {
  const material = useThemeMaterial();
  if (!material.pop) return undefined;
  return { borderWidth: 2, borderColor: material.look.line, borderRadius: 999, paddingHorizontal: 10, minHeight: 30, backgroundColor: 'transparent' };
}

/**
 * Pop, Home feed row sticker (Guy's picks H and K, Dec 6): the sticker's side
 * padding and the person pill, and the sticker itself. The row inside draws
 * it (components/pop-row-face.tsx): a row that swipes inside its sliding
 * layer, so the sticker spans the row and slides as one piece, pill
 * included, instead of a white inner card sliding inside a coloured frame.
 */
export type PopRowFrame = {
  left: number;
  right: number;
  /** The person pill's colours: one per person the row is for. */
  band: readonly string[] | null;
  ink: string;
  /** The sticker's outline, fill, corners and drop. */
  sticker: ViewStyle | undefined;
  /** A row inside a list card (Tasks): no sticker drop, so no room is kept for one and the row never sinks. */
  flat?: boolean;
};
export const PopRowFrameContext = React.createContext<PopRowFrame | null>(null);
export function usePopRowFrame(): PopRowFrame | null {
  return React.useContext(PopRowFrameContext);
}

/**
 * The person pill: a small raised pill in the person's colour, outlined and
 * dropped in ink. Several people share the row: one block per person, top to
 * bottom, with an ink line between (Guy's pick B, Dec 7; web: core blockBandCss).
 */
export function PopRowBand({ band, ink }: { band: string | readonly string[]; ink: string }) {
  const colors = typeof band === 'string' ? [band] : band;
  if (colors.length === 0) return null;
  const striped = colors.length > 1;
  return (
    <>
      <View pointerEvents="none" style={{ position: 'absolute', left: 9, top: 12, bottom: 10, width: 10, borderRadius: 6, backgroundColor: ink }} />
      <View
        pointerEvents="none"
        style={{ position: 'absolute', left: 7, top: 10, bottom: 12, width: 10, borderRadius: 6, backgroundColor: colors[0], borderWidth: 2, borderColor: ink, overflow: striped ? 'hidden' : undefined }}
      >
        {striped
          ? colors.map((c, i) => <View key={i} style={{ flex: 1, backgroundColor: c, borderTopWidth: i === 0 ? 0 : 2, borderTopColor: ink }} />)
          : null}
      </View>
    </>
  );
}
