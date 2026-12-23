// HOUP-964: one set of swipe motion for many rows.
//
// A row's swipe, peel, well and hold move about 25 Reanimated values and need about a dozen animated
// styles and reactions. Every row used to build all of them as it mounted, even though at most a
// finger's worth of rows ever moves at once: a 30-row page built about a thousand hooks it never used.
//
// The lane builds them once, as a few slots, for the whole app. A resting row holds no slot and draws
// with no animated style at all. The finger lands on a row and its gesture takes a free slot on the UI
// thread at once (the values start moving there), and the row puts the slot's styles on its views. Once
// the slot is back at rest and the finger is off, the row lets the styles go and the slot is free again.
// A few slots, not one, so a row still on its way out (a Done stamped, a row flown off) never stops the
// next row's pull.
//
// The values never change their names or numbers here: the moves are the ones swipe-actions.tsx ran
// per row, worked out the same way, on values a row now borrows (Guy's picks: the feel stays exactly).
import * as React from 'react';
import type { ViewStyle } from 'react-native';
import {
  cancelAnimation,
  makeMutable,
  runOnJS,
  runOnUI,
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedStyle,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { GRAPHITE_SWIPE, POP_HOLD, POP_PEEL_FOLD, popHoldShake, popPeelEdge, popPeelLip, springPhysics } from '@homeup/core';
import type { PeelState } from './peel-line';

const PF = POP_PEEL_FOLD;
const FOLD_PARK = springPhysics(PF.park);
const WELL_HOP = springPhysics(GRAPHITE_SWIPE.icon.hop);
/** Room around the sticker for the fold's clip, which turns: wide enough that only the fold line ever cuts. */
export const CLIP_PAD_X = 120;
export const CLIP_PAD_Y = 220;
/** How many rows can be in motion at once (one under the finger, the rest on their way home or out). */
export const SWIPE_SLOTS = 8;

/** Which gesture of the row has the finger: each sets its own bit, so one ending does not let the slot go. */
export const TOUCH_PAN = 1;
export const TOUCH_HOLD = 2;

/** One slot's values: every value a moving row used to build for itself (swipe-actions.tsx). */
export interface SwipeSlotValues {
  /** The row holding the slot, 0 while it is free. */
  owner: SharedValue<number>;
  /**
   * Goes up on every touch that takes the slot. A free or an attach that was asked for under an older
   * touch is stale and does nothing (a quick re-touch, a busy JS thread answering late).
   */
  gen: SharedValue<number>;
  /** The row's gestures that have the finger (TOUCH_PAN | TOUCH_HOLD). */
  touch: SharedValue<number>;
  /** The holding row's kind, set as it takes the slot: 1 for a peeling Pop row, 1 for a Graphite well row. */
  peels: SharedValue<number>;
  well: SharedValue<number>;
  /** The sliding row's place (plain and well rows). */
  offset: SharedValue<number>;
  rowW: SharedValue<number>;
  wellArmed: SharedValue<number>;
  wellHop: SharedValue<number>;
  wellLabel: SharedValue<number>;
  /** 1 once a flown row's move ran: its place stays empty until the list lets go of it. */
  wellGone: SharedValue<number>;
  /** The side a finish is flying the row out to (1 or -1), 0 when none is. */
  wellFlying: SharedValue<number>;
  /** 1 from a finish's let-go until the row is back (give-up) or handed to another item: no new pull. */
  wellBusy: SharedValue<number>;
  wellOutUI: SharedValue<number>;
  /** The peel (the mock's peelSet). */
  fold: SharedValue<number>;
  side: SharedValue<number>;
  shown: SharedValue<number>;
  /** 1 once the pull is long enough that a let-go does the first command. */
  armed: SharedValue<number>;
  edges: SharedValue<number[]>;
  parked: SharedValue<number>;
  chosen: SharedValue<number>;
  trayWidth: SharedValue<number>;
  face: SharedValue<{ w: number; h: number }>;
  /** Turns 1 on the UI thread's frame of a lift's pop. */
  liftGo: SharedValue<number>;
  /** The hold (pop-hold.tsx). */
  clock: SharedValue<number>;
  shake: SharedValue<number>;
  lift: SharedValue<number>;
  /** Ticks once a view is on the screen, so its style is worked out again (redraw-on-screen.ts). */
  trayDrawn: SharedValue<number>;
  lipDrawn: SharedValue<number>;
  wellDrawn: SharedValue<number>;
}

/** What a row puts on its views while it holds a slot. */
type SlotStyle = ReturnType<typeof useAnimatedStyle<ViewStyle>>;
export interface SwipeSlotStyles {
  card: SlotStyle;
  clip: SlotStyle;
  face: SlotStyle;
  tray: SlotStyle;
  underlay: SlotStyle;
  slideFace: SlotStyle;
  wellShown: SlotStyle;
  lip: ReturnType<typeof useAnimatedProps<{ d: string }>>;
}

/** What the lane tells the row that holds a slot. */
export interface SwipeSlotOwner {
  me: number;
  /** A finish's fly is off its place (the mock's fly is done about 0.2 s in). */
  flown: (d: number) => void;
  /** The slot is at rest and the finger is off, as of touch `gen`: let its styles go, then free it. */
  rested: (gen: number) => void;
}

export interface SwipeLane {
  values: readonly SwipeSlotValues[];
  styles: (SwipeSlotStyles | undefined)[];
  peel: readonly PeelState[];
  owners: (SwipeSlotOwner | null)[];
}

const mutable = <T,>(v: T) => makeMutable(v) as SharedValue<T>;
function makeSlotValues(): SwipeSlotValues {
  return {
    owner: mutable(0),
    gen: mutable(0),
    touch: mutable(0),
    peels: mutable(0),
    well: mutable(0),
    offset: mutable(0),
    rowW: mutable(0),
    wellArmed: mutable(0),
    wellHop: mutable(1),
    wellLabel: mutable(0),
    wellGone: mutable(0),
    wellFlying: mutable(0),
    wellBusy: mutable(0),
    wellOutUI: mutable(0),
    fold: mutable(0),
    side: mutable(0),
    shown: mutable(0),
    armed: mutable(0),
    edges: mutable<number[]>([]),
    parked: mutable(0),
    chosen: mutable(-1),
    trayWidth: mutable(0),
    face: mutable({ w: 0, h: 0 }),
    liftGo: mutable(0),
    clock: mutable(0),
    shake: mutable(0),
    lift: mutable(0),
    trayDrawn: mutable(0),
    lipDrawn: mutable(0),
    wellDrawn: mutable(0),
  };
}

/** Nothing in the slot is moving or out of its place. */
export function slotAtRest(v: SwipeSlotValues): boolean {
  'worklet';
  return (
    v.offset.value === 0 &&
    v.fold.value === 0 &&
    v.side.value === 0 &&
    v.chosen.value < 0 &&
    v.parked.value === 0 &&
    v.wellGone.value === 0 &&
    v.wellBusy.value === 0 &&
    v.wellFlying.value === 0 &&
    v.shake.value === 0 &&
    v.lift.value === 0
  );
}

/** What a row hands its slot as the finger lands: its kind and sizes, worked out on the JS side. */
export interface SlotTaker {
  me: number;
  peels: number;
  well: number;
  rowW: number;
  faceW: number;
  faceH: number;
}

/**
 * The finger landed on a row (`bit` says which of its gestures): the slot it holds, or a free one it now
 * holds, set up for it on the UI thread at once, so the values can move before the JS side answers.
 * A new touch bumps `gen`. -1 when every slot is busy (the touch then does nothing).
 */
export function takeSlot(values: readonly SwipeSlotValues[], t: SlotTaker, bit: number): number {
  'worklet';
  let i = -1;
  for (let k = 0; k < values.length; k++) if (values[k].owner.value === t.me) i = k;
  if (i < 0) {
    for (let k = 0; k < values.length && i < 0; k++) if (values[k].owner.value === 0) i = k;
    if (i < 0) return -1;
    const v = values[i];
    v.owner.value = t.me;
    // What the last row left that a pull does not set again before it reads it.
    v.shown.value = 0;
    v.armed.value = 0;
    v.edges.value = [];
    v.wellArmed.value = 0;
    v.wellHop.value = 1;
    v.wellLabel.value = 0;
    v.liftGo.value = 0;
  }
  const v = values[i];
  if (bit) v.gen.value = v.gen.value + 1;
  v.touch.value = v.touch.value | bit;
  v.peels.value = t.peels;
  v.well.value = t.well;
  v.rowW.value = t.rowW;
  if (v.face.value.w !== t.faceW || v.face.value.h !== t.faceH) v.face.value = { w: t.faceW, h: t.faceH };
  return i;
}

/** The slot the row holds, or -1. */
export function slotOf(values: readonly SwipeSlotValues[], me: number): number {
  'worklet';
  for (let i = 0; i < values.length; i++) if (values[i].owner.value === me) return i;
  return -1;
}

/** Every value back to rest at once, with no move. */
export function resetSlot(v: SwipeSlotValues): void {
  'worklet';
  const all = [v.offset, v.wellArmed, v.wellLabel, v.wellGone, v.wellFlying, v.wellBusy, v.wellOutUI, v.fold, v.side, v.shown, v.parked, v.liftGo, v.clock, v.shake, v.lift, v.wellHop, v.chosen];
  for (const s of all) cancelAnimation(s);
  v.offset.value = 0;
  v.wellArmed.value = 0;
  v.wellLabel.value = 0;
  v.wellGone.value = 0;
  v.wellFlying.value = 0;
  v.wellBusy.value = 0;
  v.wellOutUI.value = 0;
  v.fold.value = 0;
  v.side.value = 0;
  v.shown.value = 0;
  v.armed.value = 0;
  v.edges.value = [];
  v.parked.value = 0;
  v.chosen.value = -1;
  v.liftGo.value = 0;
  v.clock.value = 0;
  v.shake.value = 0;
  v.lift.value = 0;
  v.wellHop.value = 1;
}

/**
 * The row let the slot's styles go (or had none on): free it, if it is still the row's, from the same
 * touch, at rest with the finger off. A newer touch keeps it: its own rest frees it later.
 */
export function freeSlot(lane: SwipeLane, i: number, me: number, gen: number): void {
  const v = lane.values[i];
  runOnUI(() => {
    'worklet';
    if (v.owner.value === me && v.gen.value === gen && v.touch.value === 0 && slotAtRest(v)) v.owner.value = 0;
  })();
}

/** A row that goes away while it holds a slot: the slot is put back to rest and freed. */
export function dropSlot(lane: SwipeLane, i: number, me: number): void {
  const v = lane.values[i];
  if (lane.owners[i]?.me === me) lane.owners[i] = null;
  runOnUI(() => {
    'worklet';
    if (v.owner.value !== me) return;
    resetSlot(v);
    v.touch.value = 0;
    v.owner.value = 0;
  })();
}

/** Ticks a slot's drawn values two UI frames after its views are on the screen (redraw-on-screen.ts). */
export function redrawSlot(v: SwipeSlotValues, which: 'tray' | 'lip' | 'well' | 'all'): void {
  runOnUI(() => {
    'worklet';
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (which === 'tray' || which === 'all') v.trayDrawn.value = v.trayDrawn.value + 1;
        if (which === 'lip' || which === 'all') v.lipDrawn.value = v.lipDrawn.value + 1;
        if (which === 'well' || which === 'all') v.wellDrawn.value = v.wellDrawn.value + 1;
      });
    });
  })();
}

const SwipeLaneContext = React.createContext<SwipeLane | null>(null);

export function useSwipeLane(): SwipeLane | null {
  return React.useContext(SwipeLaneContext);
}

/**
 * The app's swipe slots. Put once near the root; a row outside any lane makes a lane of one for itself.
 * A lane inside another lane adds nothing: the outer one serves.
 */
export function SwipeLaneProvider({ children, slots = SWIPE_SLOTS }: { children: React.ReactNode; slots?: number }) {
  const outer = React.useContext(SwipeLaneContext);
  // Built only by the outermost lane: an inner one (a nested theme, a sheet) builds nothing.
  const [lane] = React.useState<SwipeLane | null>(() => {
    if (outer) return null;
    const values = Array.from({ length: slots }, makeSlotValues);
    return {
      values,
      styles: new Array(slots).fill(undefined),
      owners: new Array(slots).fill(null),
      peel: values.map((v) => ({ fold: v.fold, shown: v.shown, armed: v.armed, edges: v.edges, chosen: v.chosen, width: v.trayWidth, side: v.side, parked: v.parked })),
    };
  });
  if (!lane) return <>{children}</>;
  return (
    <SwipeLaneContext.Provider value={lane}>
      {/* The slots' styles are made before the rows that use them render (siblings render in order). */}
      {lane.values.map((v, i) => (
        <SlotCell key={i} lane={lane} index={i} />
      ))}
      {children}
    </SwipeLaneContext.Provider>
  );
}

/** One slot's styles and reactions: the same worklets each row ran for itself before (swipe-actions.tsx). */
function SlotCell({ lane, index }: { lane: SwipeLane; index: number }) {
  const v = lane.values[index];
  const flown = React.useCallback((d: number) => lane.owners[index]?.flown(d), [lane, index]);
  const rested = React.useCallback((owner: number, gen: number) => {
    const o = lane.owners[index];
    if (o && o.me === owner) o.rested(gen);
    // No row listening (it went away, or never heard of the touch): free it here, with the same checks.
    else freeSlot(lane, index, owner, gen);
  }, [lane, index]);

  // Graphite's arm: the glyph hops from small to full, and the label fades in.
  useAnimatedReaction(
    () => (v.well.value && Math.abs(v.offset.value) >= GRAPHITE_SWIPE.threshold ? 1 : 0),
    (now, was) => {
      if (was === null || now === was) return;
      v.wellArmed.value = now;
      if (now) {
        v.wellHop.value = GRAPHITE_SWIPE.icon.from;
        v.wellHop.value = withSpring(1, WELL_HOP);
      }
      v.wellLabel.value = withTiming(now, { duration: GRAPHITE_SWIPE.label.fadeMs });
    }
  );
  // A parked line whose commands were measured late moves to clear them all.
  useAnimatedReaction(
    () => (v.parked.value && v.edges.value.length > 0 ? Math.max(...v.edges.value) + PF.linePx : -1),
    (line, was) => {
      if (line < 0 || line === was || v.chosen.value >= 0) return;
      if (Math.abs(v.fold.value - line) > 0.5) v.fold.value = withSpring(line, FOLD_PARK);
    }
  );
  // The mock's fly is done once the row is off its place (about 0.2 s): its move runs then, not
  // when the spring's long tail settles (film houp731: the well stayed half a second after the row).
  useAnimatedReaction(
    () => (v.wellFlying.value !== 0 && Math.abs(v.offset.value) >= Math.max(1, v.rowW.value) ? v.wellFlying.value : 0),
    (d, was) => {
      if (!d || d === was) return;
      v.wellFlying.value = 0;
      runOnJS(flown)(d);
    }
  );
  // Back at rest with the finger off: the row lets the slot go.
  // Keyed by the touch, so a new touch that comes to rest again is heard again.
  useAnimatedReaction(
    () => (v.owner.value !== 0 && v.touch.value === 0 && slotAtRest(v) ? v.gen.value : -1),
    (gen, was) => {
      if (gen >= 0 && gen !== was) runOnJS(rested)(v.owner.value, gen);
    }
  );

  const card = useAnimatedStyle(() => {
    const k = (v.trayDrawn.value, v.shake.value);
    const j = popHoldShake(v.clock.value);
    const up = v.lift.value;
    // A peeling row never moves: only its fold does.
    const o = v.peels.value ? 0 : v.offset.value;
    return {
      transform: [
        { translateX: o + k * j.x },
        { translateY: k * j.y - up * POP_HOLD.liftPx },
        { rotate: `${k * j.deg}deg` },
        { scale: 1 + up * (POP_HOLD.liftScale - 1) },
      ],
    };
  });
  // The fold's clip: a box, far bigger than the sticker, whose near edge is
  // the fold line. It is moved to the line and turned to its lean, and the
  // sticker inside is moved back the other way, so it stays where it is and
  // only what lies behind the fold is cut off (the mock's clip-path).
  const clip = useAnimatedStyle(() => {
    const f = (v.trayDrawn.value, v.fold.value);
    const d = v.side.value;
    if (!v.peels.value || f < 0.5 || !d) return { transform: [{ translateX: 0 }, { rotate: '0rad' }] };
    const edge = popPeelEdge(f, v.face.value.h);
    const t = d * (edge.x + CLIP_PAD_X);
    return { transformOrigin: d > 0 ? 'left center' : 'right center', transform: [{ translateX: t }, { rotate: `${d * edge.lean}rad` }] };
  });
  const face = useAnimatedStyle(() => {
    const f = (v.trayDrawn.value, v.fold.value);
    const d = v.side.value;
    const { w, h } = v.face.value;
    if (!v.peels.value || f < 0.5 || !d) return { transform: [{ translateX: 0 }, { translateY: 0 }, { rotate: '0rad' }] };
    const edge = popPeelEdge(f, h);
    const t = d * (edge.x + CLIP_PAD_X);
    const phi = d * edge.lean;
    return {
      transformOrigin: [d > 0 ? -CLIP_PAD_X : w + CLIP_PAD_X, h / 2, 0],
      transform: [{ translateX: -t * Math.cos(phi) }, { translateY: t * Math.sin(phi) }, { rotate: `${-phi}rad` }],
    };
  });
  // Only while the sticker is folded back: a press sinks the row and would show the tray's edge
  // above it (film 848e, a plain tap after Mine). The mock has no tray until a pull starts.
  const tray = useAnimatedStyle(() => ({ opacity: v.trayDrawn.value >= 0 && v.side.value !== 0 && v.fold.value > 0.5 ? 1 : 0 }));
  const underlay = useAnimatedStyle(() => ({ opacity: (v.trayDrawn.value, v.offset.value !== 0 ? 1 : 0) }));
  // The well's row wears the kit's face while it slides: at rest it is the card's.
  const slideFace = useAnimatedStyle(() => ({ opacity: (v.wellDrawn.value, v.offset.value !== 0 && !v.wellGone.value ? 1 : 0) }));
  const wellShown = useAnimatedStyle(() => ({ opacity: (v.wellDrawn.value, v.wellGone.value ? 0 : 1) }));
  const lip = useAnimatedProps(() => ({
    d: v.lipDrawn.value >= 0 && v.peels.value && v.side.value !== 0 ? popPeelLip(v.fold.value, v.face.value.w, v.face.value.h, v.side.value) || 'M0 0' : 'M0 0',
  }));

  // Every render: a slot cell made again (Fast Refresh) hands out its new styles.
  lane.styles[index] = { card, clip, face, tray, underlay, slideFace, wellShown, lip };
  return null;
}
