// A group of rows as one raised card with its head inside (theme kit
// `groups: 'cards'`, Graphite's round 3 pick "aisle cards"). A flattened list
// (FlashList) draws a group as separate rows, so the card is drawn slice by
// slice: the head is the top slice, the rows are middle slices with an inset
// hairline between them, and the add row closes the card. Each slice wears
// its part of the rest shadow (top light and ring on top, the drop at the
// bottom), so the slices join without a seam. Every value is core
// GRAPHITE_GROUP (the mock's .gcard, .ga, .gi). The edge light is drawn in
// each slice it reaches, shifted by that slice's top, so the slices join into
// one light.
import * as React from 'react';
import { PixelRatio, StyleSheet, View, type LayoutChangeEvent, type ViewProps, type ViewStyle } from 'react-native';
import { makeMutable, type SharedValue } from 'react-native-reanimated';
import { GRAPHITE_GROUP } from '@homeup/core';
import { ArriveView } from './arrive';
import { RowHost } from './row-host';
import { EDGE_LIGHT_REACH, EdgeLight, igniteLight } from './edge-light';
import { kitFaceStyle } from '../lib/kit-face';
import { useStillMotion, useThemeMaterial } from '../theme/theme-provider';
import type { RowPos } from '../lib/virtual-list';

const G = GRAPHITE_GROUP;
// The mock's 1 px ring on whole device pixels: at a density like 2.625 a 1 dp
// border lands between pixels on the square slices but not on the rounded
// head, so the card edge stepped in under the head.
const RING = PixelRatio.roundToNearestPixel(1);

const InGroupCard = React.createContext(false);

/** True inside a GroupCardSlice: a row there drops its own corners, so the card stays one piece. */
export function useInGroupCard(): boolean {
  return React.useContext(InGroupCard);
}

/** Whether this theme draws a list's groups as cards with the head inside. */
export function useGroupCards(): boolean {
  return useThemeMaterial().kit.groups === 'cards';
}

// Each card's slice heights, so a slice knows how far below the card's top it starts.
const heights = new Map<string, number[]>();
const listeners = new Map<string, Set<() => void>>();

function setHeight(group: string, index: number, h: number, last: boolean) {
  const list = heights.get(group) ?? [];
  const closes = last && (lastSlice.get(group) !== index || list.length > index + 1);
  if (closes) {
    // The card ends here now: the places past it are from when it was longer (an aisle that was folded).
    lastSlice.set(group, index);
    list.length = Math.min(list.length, index + 1);
  }
  if (list[index] === h && !closes) return;
  list[index] = h;
  heights.set(group, list);
  listeners.get(group)?.forEach((fn) => fn());
}

function topOf(group: string, index: number): number | null {
  const list = heights.get(group);
  let top = 0;
  for (let i = 0; i < index; i++) {
    const h = list?.[i];
    if (h == null) return null;
    top += h;
  }
  return top;
}

/** A value worked out from the card's slice heights, kept current as they are measured. */
function useSliceValue<T>(group: string, read: (group: string, index: number) => T, index = 0): T {
  const subscribe = React.useCallback(
    (fn: () => void) => {
      const set = listeners.get(group) ?? new Set();
      set.add(fn);
      listeners.set(group, set);
      return () => {
        set.delete(fn);
        if (set.size === 0) listeners.delete(group);
      };
    },
    [group]
  );
  const now = () => read(group, index);
  return React.useSyncExternalStore(subscribe, now, now);
}

function useSliceTop(group: string, index: number): number | null {
  return useSliceValue(group, topOf, index);
}

// Which slice closes each card, so a card shorter than its light's reach is known to be whole.
const lastSlice = new Map<string, number>();

/** Whether every slice the card's light reaches is measured, so each one can draw its part. */
function lightReady(group: string): boolean {
  const list = heights.get(group) ?? [];
  let top = 0;
  for (let i = 0; top < EDGE_LIGHT_REACH; i++) {
    if (list[i] == null) return i > 0 && lastSlice.get(group) === i - 1;
    top += list[i];
  }
  return true;
}

// Each card's one light (EdgeLight `level`). A light per slice could not keep the card in step: the phone
// starts an animation when it next draws, so while it was busy with a new page the first slice's light fell
// behind, and a lower slice has no light at all until the ones above it are measured. So the card waits for
// every slice its light reaches, then ignites once for all of them.
// Kept while any slice of the card is mounted: a card drawn again later (a theme change, an aisle emptied and filled) ignites afresh.
interface CardLight {
  level: SharedValue<number>;
  ignited: boolean;
  slices: number;
}
const cardLights = new Map<string, CardLight>();
function useCardLight(group: string): SharedValue<number> {
  const still = useStillMotion();
  const card = React.useMemo(() => {
    let found = cardLights.get(group);
    if (!found) cardLights.set(group, (found = { level: makeMutable(still ? 1 : 0), ignited: false, slices: 0 }));
    return found;
    // `still` only sets how a new card's light begins; the effect below follows a later change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group]);
  // A layout effect: React runs every cleanup of a commit before any slice records its height below, so a card
  // whose cells are all swapped in one commit does not lose the heights its new cells just gave.
  React.useLayoutEffect(() => {
    card.slices++;
    if (!cardLights.has(group)) cardLights.set(group, card);
    return () => {
      if (--card.slices > 0 || cardLights.get(group) !== card) return;
      cardLights.delete(group);
      // Nothing of the card is drawn: it can come back folded or longer, so it is measured again.
      heights.delete(group);
      lastSlice.delete(group);
    };
  }, [group, card]);
  const ready = useSliceValue(group, lightReady);
  React.useEffect(() => {
    if (still) {
      card.ignited = true;
      card.level.value = 1;
    } else if (ready && !card.ignited) {
      card.ignited = true;
      igniteLight(card.level);
    }
  }, [card, still, ready]);
  return card.level;
}

/** How far below this slice's top the whole card's middle is, once every slice above and below is measured. */
function middleOf(group: string, index: number): number | null {
  const list = heights.get(group);
  const top = topOf(group, index);
  if (!list || top == null) return null;
  let total = 0;
  for (let i = 0; i < list.length; i++) {
    if (list[i] == null) return null;
    total += list[i];
  }
  return total / 2 - top;
}

function useSliceMiddle(group: string, index: number): number | null {
  return useSliceValue(group, middleOf, index);
}

const slices = new Map<RowPos, ViewStyle>();

/** The frame of one slice of a group card, for its place in the card. */
export function groupSliceStyle(pos: RowPos): ViewStyle {
  const known = slices.get(pos);
  if (known) return known;
  const top = pos === 'first' || pos === 'only';
  const bottom = pos === 'last' || pos === 'only';
  const shadow = [top ? G.topLight : null, bottom ? G.drop : null].filter(Boolean).join(', ');
  const style: ViewStyle = {
    borderColor: G.ring,
    borderLeftWidth: RING,
    borderRightWidth: RING,
    borderTopWidth: top ? RING : 0,
    borderBottomWidth: bottom ? RING : 0,
    borderTopLeftRadius: top ? G.radius : 0,
    borderTopRightRadius: top ? G.radius : 0,
    borderBottomLeftRadius: bottom ? G.radius : 0,
    borderBottomRightRadius: bottom ? G.radius : 0,
    overflow: 'hidden',
    ...(shadow ? { boxShadow: shadow } : null),
  };
  slices.set(pos, style);
  return style;
}

export interface GroupCardSliceProps extends ViewProps {
  /** The card this slice belongs to, unique on the screen (an aisle key). */
  group: string;
  /** The slice's place in its card, counting the head as 0. */
  index: number;
  pos: RowPos;
  /** The section whose edge light the card wears. */
  sectionId?: string;
  /** Rows below another row draw the inset hairline above them. */
  divider?: boolean;
}

/**
 * One slice of a group card. The top slice takes the lit face (surfaceTop
 * falling to surface); the rest sit on the card fill.
 */
export function GroupCardSlice({ group, index, pos, sectionId, divider, style, className, onLayout, children, ...props }: GroupCardSliceProps) {
  const material = useThemeMaterial();
  const top = useSliceTop(group, index);
  // A page that rises in (theme kit page 'rise') moves the card's slices as one block: one turn, scaled about the card's middle.
  const middle = useSliceMiddle(group, index);
  const light = useCardLight(group);
  const origin = React.useMemo<ViewStyle | null>(() => (middle == null ? null : { transformOrigin: ['50%', middle, 0] }), [middle]);
  const overlaps = pos === 'first' || pos === 'middle';
  // The next slice starts 1 px into an overlapping one (REACH).
  const measured = React.useRef<number | null>(null);
  const layout = React.useCallback(
    (e: LayoutChangeEvent) => {
      measured.current = Math.round(e.nativeEvent.layout.height);
      setHeight(group, index, measured.current - (overlaps ? 1 : 0), !overlaps);
      onLayout?.(e);
    },
    [group, index, onLayout, overlaps]
  );
  // A recycled cell keeps its size, so onLayout does not fire when the same
  // view takes another place: record the last height under the new place.
  React.useLayoutEffect(() => {
    if (measured.current != null) setHeight(group, index, measured.current - (overlaps ? 1 : 0), !overlaps);
  }, [group, index, overlaps]);
  // The head wears the lit face; the rest paint the flat fill the same way (G.fill).
  const face = kitFaceStyle(index === 0 ? material.kit.face : G.fill);
  // A flattened list places rows at fractional pixels, so the ground showed
  // through as a dark line between slices: each slice but the last reaches
  // 1 px under the next one.
  const reach = overlaps ? REACH : null;
  return (
    <ArriveView {...props} only="rise" group={`group-card:${group}`} onLayout={layout} className={['bg-card', className].filter(Boolean).join(' ')} style={[groupSliceStyle(pos), face, reach, origin, style]}>
      {sectionId != null && top != null && (
        // The light stops above the reach row: the slice below draws that row
        // with its own light, and two lights there read as a bright line.
        <View pointerEvents="none" style={overlaps ? LIGHT_ABOVE_REACH : StyleSheet.absoluteFill}>
          <EdgeLight sectionId={sectionId} top={top} level={light} />
        </View>
      )}
      {divider && (
        // At 1 px, below the slice above's 1 px reach, so it shows whichever cell paints last.
        <View pointerEvents="none" style={{ position: 'absolute', top: 1, left: G.divider.left, right: G.divider.right, height: 1, backgroundColor: G.divider.color }} />
      )}
      {/* A row slice is its row's place: square in the middle of the card (HOUP-774). */}
      <RowHost pos={pos} radius={G.radius} ground={face ?? undefined}>
        <InGroupCard.Provider value>{children}</InGroupCard.Provider>
      </RowHost>
    </ArriveView>
  );
}

const REACH: ViewStyle = { marginBottom: -1, paddingBottom: 1 };
const LIGHT_ABOVE_REACH: ViewStyle = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 1, overflow: 'hidden' };
