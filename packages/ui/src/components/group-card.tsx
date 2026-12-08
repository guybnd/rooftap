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
import { GRAPHITE_GROUP } from '@homeup/core';
import { EdgeLight } from './edge-light';
import { kitFaceStyle } from '../lib/kit-face';
import { useThemeMaterial } from '../theme/theme-provider';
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

function setHeight(group: string, index: number, h: number) {
  const list = heights.get(group) ?? [];
  if (list[index] === h) return;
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

function useSliceTop(group: string, index: number): number | null {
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
  return React.useSyncExternalStore(subscribe, () => topOf(group, index), () => topOf(group, index));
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
  const overlaps = pos === 'first' || pos === 'middle';
  // The next slice starts 1 px into an overlapping one (REACH).
  const measured = React.useRef<number | null>(null);
  const layout = React.useCallback(
    (e: LayoutChangeEvent) => {
      measured.current = Math.round(e.nativeEvent.layout.height);
      setHeight(group, index, measured.current - (overlaps ? 1 : 0));
      onLayout?.(e);
    },
    [group, index, onLayout, overlaps]
  );
  // A recycled cell keeps its size, so onLayout does not fire when the same
  // view takes another place: record the last height under the new place.
  React.useLayoutEffect(() => {
    if (measured.current != null) setHeight(group, index, measured.current - (overlaps ? 1 : 0));
  }, [group, index, overlaps]);
  // The head wears the lit face; the rest paint the flat fill the same way (G.fill).
  const face = kitFaceStyle(index === 0 ? material.kit.face : G.fill);
  // A flattened list places rows at fractional pixels, so the ground showed
  // through as a dark line between slices: each slice but the last reaches
  // 1 px under the next one.
  const reach = overlaps ? REACH : null;
  return (
    <View {...props} onLayout={layout} className={['bg-card', className].filter(Boolean).join(' ')} style={[groupSliceStyle(pos), face, reach, style]}>
      {sectionId != null && top != null && (
        // The light stops above the reach row: the slice below draws that row
        // with its own light, and two lights there read as a bright line.
        <View pointerEvents="none" style={overlaps ? LIGHT_ABOVE_REACH : StyleSheet.absoluteFill}>
          <EdgeLight sectionId={sectionId} top={top} />
        </View>
      )}
      {divider && (
        // At 1 px, below the slice above's 1 px reach, so it shows whichever cell paints last.
        <View pointerEvents="none" style={{ position: 'absolute', top: 1, left: G.divider.left, right: G.divider.right, height: 1, backgroundColor: G.divider.color }} />
      )}
      <InGroupCard.Provider value>{children}</InGroupCard.Provider>
    </View>
  );
}

const REACH: ViewStyle = { marginBottom: -1, paddingBottom: 1 };
const LIGHT_ABOVE_REACH: ViewStyle = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 1, overflow: 'hidden' };
