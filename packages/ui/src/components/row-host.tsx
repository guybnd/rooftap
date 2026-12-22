// A swiped row's place (HOUP-774). A row often sits inside a box that keeps
// side room around it (a card's `px-4`) or that gives it its corners (the
// first and last row of a group). The row's own box does not know either, so
// what a swipe shows under the row (Graphite's well, Pop's tray, the plain
// fill) stopped short of the card's edges and wore corners of its own.
//
// The box that holds rows marks its inside with a RowHost. A SwipeActions in
// it measures how far its own box sits from the host's sides, and draws every
// fill, and the face that slides over it, out to the host's edges with the
// host's corners. A host that clips (a Card with `overflow-hidden`) gives no
// corners: its own corners cut the fill.
import * as React from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import type { RowPos } from '../lib/virtual-list';
import { useThemeMaterial } from '../theme/theme-provider';
import { useOnce } from '../lib/row-kit';


export interface RowCorners {
  tl: number;
  tr: number;
  br: number;
  bl: number;
}

/** The outline a framed slice wears (`groupFrameClass` border, GroupCardSlice ring). */
const SLICE_LINE = 1;

const SQUARE: RowCorners = { tl: 0, tr: 0, br: 0, bl: 0 };

/** The corners of a framed row slice at its place in the group. */
export function rowSliceCorners(pos: RowPos, radius: number): RowCorners {
  const top = pos === 'first' || pos === 'only' ? radius : 0;
  const bottom = pos === 'last' || pos === 'only' ? radius : 0;
  return { tl: top, tr: top, br: bottom, bl: bottom };
}

/** As a style: the fill's corners. */
export function cornerStyle(c: RowCorners): ViewStyle {
  return { borderTopLeftRadius: c.tl, borderTopRightRadius: c.tr, borderBottomRightRadius: c.br, borderBottomLeftRadius: c.bl };
}

type Rect = { x: number; y: number; width: number; height: number };

interface RowHostValue {
  mark: React.RefObject<View | null>;
  /**
   * The host's place on screen, measured once per frame for all its rows: a
   * group of N rows measured the host N times on every mount and re-layout
   * (Pop batch 4).
   */
  place: (cb: (rect: Rect) => void) => void;
  /** Rows to measure again when the host's own size changes (a row's body opens below it: its feet are no longer the host's). */
  watch: (fn: () => void) => () => void;
  corners: RowCorners;
  /** The host's own face (Graphite's flat fill on a group's rows), for the row that slides over the fill. */
  ground?: ViewStyle;
}

const RowHostContext = React.createContext<RowHostValue | null>(null);

export interface RowHostProps {
  children?: React.ReactNode;
  /** The host's corners when it does not clip its rows; leave out for a box with `overflow-hidden`. */
  corners?: RowCorners;
  /** A row slice's place in its group: its corners come from `groupFrameClass`. */
  pos?: RowPos;
  /** The group's corner radius, with `pos` (default the theme's `rounded-xl`, which `groupFrameClass` wears). */
  radius?: number;
  ground?: ViewStyle;
  /** Not a place, and a wall: its rows keep their own box (a box that does not clip them). */
  off?: boolean;
  /** Not a place of its own: its rows keep the place of the host around it (an aisle card's slice). */
  pass?: boolean;
}

/**
 * Marks the inside of a box that holds rows (Card, ListGroup, a group's row slice).
 * Draw it as a child of that box: its mark fills the box's inside.
 */
export function RowHost({ children, corners, pos, radius, ground, off, pass }: RowHostProps) {
  const mark = React.useRef<View>(null);
  const material = useThemeMaterial();
  // Inside the slice's 1 dp outline: the inner corner is the outer one less the outline, or the slice's own
  // ground shows as a hairline between the fill and the outline on the curves (Pop day).
  const c = corners ?? (pos ? rowSliceCorners(pos, Math.max(0, (radius ?? material.radiusXl) - SLICE_LINE)) : SQUARE);
  const watchers = React.useRef(new Set<() => void>());
  const watch = React.useCallback((fn: () => void) => {
    watchers.current.add(fn);
    return () => void watchers.current.delete(fn);
  }, []);
  const place = React.useMemo(() => hostPlace(mark), []);
  const value = React.useMemo<RowHostValue>(() => ({ mark, place: place.read, watch, corners: c, ground }), [c.tl, c.tr, c.br, c.bl, ground, watch, place]); // eslint-disable-line react-hooks/exhaustive-deps
  // Not a place, and a wall: rows inside keep their own box, never the place of a host further out.
  if (pass) return <>{children}</>;
  if (off) return <RowHostContext.Provider value={null}>{children}</RowHostContext.Provider>;
  return (
    <>
      <View ref={mark} testID="row-host" collapsable={false} pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={() => {
          place.forget();
          watchers.current.forEach((fn) => fn());
        }} />
      <RowHostContext.Provider value={value}>{children}</RowHostContext.Provider>
    </>
  );
}

/**
 * One measure of the host's mark per frame, shared by every row that asks in
 * that frame. Callers that ask while a measure is out wait for it.
 */
function hostPlace(mark: React.RefObject<View | null>) {
  let rect: Rect | null = null;
  let waiting: Array<(r: Rect) => void> | null = null;
  let frame: number | null = null;
  const forget = () => {
    rect = null;
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
  };
  const read = (cb: (r: Rect) => void) => {
    if (rect) return cb(rect);
    if (waiting) return void waiting.push(cb);
    const node = mark.current;
    if (!node?.measureInWindow) return;
    waiting = [cb];
    node.measureInWindow((x, y, width, height) => {
      const got = { x, y, width, height };
      const calls = waiting ?? [];
      waiting = null;
      if (width) {
        rect = got;
        // Good for this frame only: the page may scroll or move by the next.
        if (frame === null) frame = requestAnimationFrame(() => {
          rect = null;
          frame = null;
        });
      }
      calls.forEach((fn) => fn(got));
    });
  };
  return { read, forget };
}

/** How far a row's place reaches past its own box on each side. */
export interface RowReach {
  left: number;
  right: number;
}

/** The reach from the host's and the row's places on screen (x and width of each). */
export function rowReach(host: { x: number; width: number }, row: { x: number; width: number }): RowReach {
  const left = Math.max(0, Math.round(row.x - host.x));
  const right = Math.max(0, Math.round(host.x + host.width - (row.x + row.width)));
  return { left, right };
}

export interface RowPlace {
  /** Null outside a host, or until the row is measured. */
  reach: RowReach | null;
  /** The host's corners, on the edges the row shares with its host only (a row above an open body keeps square feet). */
  corners: RowCorners | null;
  ground?: ViewStyle;
  /** Measure again (the row's layout changed). */
  measure: () => void;
}

/** A row reaches past its own box by at most this much a side: a box that does not stretch never runs away. */
const MAX_REACH = 32;

interface Measured {
  reach: RowReach;
  top: boolean;
  bottom: boolean;
}

/**
 * A row's place in its host, measured on the row's layout. `off` (a Home sticker that owns its place) skips it.
 * `reaches`: the row's box takes the reach (SwipeActions' margins), so a later measure is on top of it.
 */
export function useRowPlace(row: React.RefObject<View | null>, off = false, reaches = true): RowPlace {
  const host = React.useContext(RowHostContext);
  const [got, setGot] = React.useState<Measured | null>(null);
  // Every row of a list builds this: its parts are made once per row and kept up to date (HOUP-1036).
  const box = useOnce(() => ({
    applied: { left: 0, right: 0 } as RowReach,
    active: false,
    host: null as RowHostValue | null,
    row,
    corners: null as RowCorners | null,
    cornersFrom: [undefined, undefined] as [RowCorners | undefined, Measured | null | undefined],
    measure: () => {
      if (!box.active) return;
      const node = box.row.current;
      if (!node?.measureInWindow) return;
      // The reach the row's box had when it was measured: the gap is on top of it (and is negative if the box
      // reaches past the host, which puts a reach that went too far back).
      const base = box.applied;
      box.host!.place(({ x: hx, y: hy, width: hw, height: hh }) => {
        node.measureInWindow((rx, ry, rw, rh) => {
          if (!hw || !rw) return;
          const side = (v: number) => Math.min(MAX_REACH, Math.max(0, v));
          const next: Measured = {
            reach: { left: side(Math.round(rx - hx) + base.left), right: side(Math.round(hx + hw - (rx + rw)) + base.right) },
            top: Math.abs(ry - hy) < 1.5,
            bottom: Math.abs(ry + rh - (hy + hh)) < 1.5,
          };
          setGot((was) =>
            was && was.reach.left === next.reach.left && was.reach.right === next.reach.right && was.top === next.top && was.bottom === next.bottom
              ? was
              : next
          );
        });
      });
    },
  }));
  box.applied = reaches && got ? got.reach : { left: 0, right: 0 };
  const active = !!host && !off;
  box.active = active;
  box.host = host;
  box.row = row;
  const measure = box.measure;
  // Once drawn, as well as on each layout of the row (SwipeActions' onLayout).
  React.useEffect(() => {
    if (!active) return;
    const id = requestAnimationFrame(measure);
    const unwatch = host!.watch(measure);
    return () => {
      cancelAnimationFrame(id);
      unwatch();
    };
  }, [active, measure, host]);
  const hc = host?.corners;
  // The same corners object while the host's corners and the measure stay (effects read it as a dep).
  if (box.cornersFrom[0] !== hc || box.cornersFrom[1] !== got) {
    box.cornersFrom = [hc, got];
    box.corners = hc && got ? { tl: got.top ? hc.tl : 0, tr: got.top ? hc.tr : 0, br: got.bottom ? hc.br : 0, bl: got.bottom ? hc.bl : 0 } : null;
  }
  if (!active || !got) return { reach: null, corners: null, measure };
  return { reach: got.reach, corners: box.corners, ground: host!.ground, measure };
}
