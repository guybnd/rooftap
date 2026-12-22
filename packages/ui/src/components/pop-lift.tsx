// Pop: a held row lifts off the page (Guy's pick "peel" A, 2026-12-07).
// "Hold a row and it peels up, with its moves as stickers around it."
//
// The hold shakes the row and pops it (primitives/pop-hold.tsx). At the pop
// the row hands itself to this host, which draws it again above the whole
// app: the page washes out, the sticker comes up off its shadow with a kick,
// ink flies off, the rows next to it get a nudge, and the row's moves fly
// out of it as stickers in a line above it (below it, for a row near the
// top). The finger that held the row can slide onto a sticker and let go, or
// let go first and tap one. A tap anywhere else drops the row back. What a
// move does to the lifted sticker is its `leave`:
//   stamp  it drops back, Done is stamped on it, and it peels off the page
//   carry  it is carried to the place named `carryTo` and put down there
//   (none) it drops back onto the page, then the move runs
// Every number is core POP_LIFT, taken from the picked mock. One host per
// window: `PopLiftHost` sits at the app root, next to the toast host.
import * as React from 'react';
import { BackHandler, Pressable, Text, View, useWindowDimensions, type LayoutRectangle } from 'react-native';
import Animated, {
  Easing,
  makeMutable,
  runOnJS,
  measure,
  runOnUI,
  useAnimatedReaction,
  useAnimatedRef,
  type AnimatedRef,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { DONE_STAMP, POP_DROPS, POP_INK, POP_LIFT, popSpring, POP_PRESS, POP_SLAP, VAPOR, springPhysics } from '@homeup/core';
import { POP_FACE, type PopRowFrame } from '../theme/sketch';
import { useStillMotion, useThemeMaterial } from '../theme/theme-provider';
import { DoneStamp } from './done-stamp';
import { useScreenActive } from '../primitives/use-loop';
import { PopPenLineContext } from './list-item';
import { InkDust } from './ink-dust';
import { PopRowFace } from './pop-row-face';
import { PopMoveSticker } from './pop-move-sticker';
import * as haptics from '../lib/haptics';
import { cornersOf, flattenKeeping, parseHardShadow } from '../lib/pop-drop';
import { useRedrawOnScreen } from '../lib/redraw-on-screen';
import { useOnce } from '../lib/row-kit';

export type LiftKind = keyof typeof POP_LIFT.actFill;

export interface LiftAct {
  key: string;
  /** One word, the way the stickers in the mocks are lettered. */
  label: string;
  /** Which of the picked stickers this is: it sets the colour. */
  kind: LiftKind;
  /** The mark before the word, drawn in the given colour. */
  icon?: (colour: string) => React.ReactNode;
  onPress: () => void;
  /** What the lifted sticker does when this move is picked. */
  leave?: 'stamp' | 'carry';
  /** For `carry`: the name of the place it is carried to (see `usePopLiftPlace`). */
  carryTo?: string;
  /**
   * The move when no Pop lift carries the row (Graphite's tray): the row plays
   * its own leave (its done moment, its snooze slide). Default `onPress`.
   */
  onOwn?: () => void;
}

export interface LiftSpec {
  /** The row's id: the row that shows up with it after a carry ends the lift. */
  id?: string;
  /** Where the row's sticker is, in the window. */
  rect: { x: number; y: number; width: number; height: number };
  frame: PopRowFrame | null;
  /** How far the hold had pressed the sticker onto its shadow, 0 to 1. */
  pressed?: number;
  /** The row, to draw again on the lifted sticker. */
  node: React.ReactNode;
  acts: LiftAct[];
  /** The lift is over. `gone`: the row has left this place, so it stays hidden. */
  onClosed: (gone: boolean) => void;
  /**
   * Drawn ahead of the pop: the lift is mounted while the hold still shakes, nearly
   * invisible and untouchable, and goes on the UI thread's frame where this turns above 0.
   * Mounted at the pop, its first draw held the stickers back up to 600 ms behind the
   * pop on a busy phone (emulator frames: pop at 420 ms, stickers at 800 to 1000 ms).
   */
  waitFor?: SharedValue<number>;
  /**
   * A move chosen before the lift: the row is lifted bare (no wash, no move stickers) and the
   * move runs at once. The peel swipe's Tomorrow does this, the way the mock's swipeDo
   * lifts the row and carries it.
   */
  pickNow?: LiftAct;
}

export interface LiftHandle {
  /** The finger that held the row moves, in window coordinates. */
  hover: (x: number, y: number) => void;
  /** That finger leaves. */
  release: () => void;
  /** The hold ended before the pop: a lift drawn ahead goes away unseen. */
  cancel: () => void;
}

type Listener = (spec: LiftSpec | null) => void;
let listener: Listener | null = null;
let handle: Pick<LiftHandle, 'hover' | 'release'> | null = null;
let current: LiftSpec | null = null;

/** Lifts a row. Null when no host is mounted, so the caller can fall back. */
export function openPopLift(spec: LiftSpec): LiftHandle | null {
  if (!listener) return null;
  current = spec;
  listener(spec);
  return {
    hover: (x, y) => handle?.hover(x, y),
    release: () => handle?.release(),
    cancel: () => {
      if (current !== spec) return;
      current = null;
      listener?.(null);
    },
  };
}

// ── The rows of a page: a sticker that pops or lands gives the ones next to it a nudge ──

type Measured = { x: number; y: number; width: number; height: number };
type NudgeRow = { measure: (then: (box: Measured | null) => void) => void; nudge: (by: number, waitMs: number) => void };
const nudgeRows = new Set<NudgeRow>();
const NUDGE = springPhysics(POP_LIFT.nudge.spring);

/**
 * A row that can be nudged: put the style on the row's own view and the ref on it too.
 * The row is only in the nudge list while its page is on screen: a sticker that pops
 * measured every row of every page kept in memory (U11). Rows draw through PopNudgeView,
 * which only Pop rows use, so other looks run none of this.
 */
export function usePopNudge(ref: React.RefObject<View | null>, on = true) {
  const by = useSharedValue(0);
  const active = useScreenActive();
  React.useEffect(() => {
    if (!on || !active) return;
    const row: NudgeRow = {
      measure: (then) => {
        const view = ref.current;
        if (!view) return then(null);
        view.measureInWindow((x, y, width, height) => then(width > 0 ? { x, y, width, height } : null));
      },
      nudge: (px, waitMs) => {
        by.value = withDelay(waitMs, withSequence(withTiming(px, { duration: 0 }), withSpring(0, NUDGE)));
      },
    };
    nudgeRows.add(row);
    return () => {
      nudgeRows.delete(row);
    };
  }, [by, on, active, ref]);
  return useAnimatedStyle(() => ({ transform: [{ translateY: by.value }] }));
}

/** How many rows a nudge would measure now (for tests). */
export function popNudgeRowCount(): number {
  return nudgeRows.size;
}

/**
 * A Pop row's own view, nudged when a sticker next to it pops or lands. A row that is not
 * a Pop row draws a plain Animated.View instead, with no nudge to run.
 */
export const PopNudgeView = React.forwardRef<View, React.ComponentProps<typeof Animated.View>>(function PopNudgeView({ style, ...props }, given) {
  // The view's ref and its ref callback, made once for the row (HOUP-1036); the callback hands
  // the node to the latest `given`.
  const box = useOnce(() => {
    const b = {
      ref: { current: null as View | null },
      given: null as React.ForwardedRef<View>,
      setRef: (node: View | null) => {
        b.ref.current = node;
        const g = b.given;
        if (typeof g === 'function') g(node);
        else if (g) g.current = node;
      },
    };
    return b;
  });
  box.given = given;
  const ref = box.ref;
  const nudge = usePopNudge(ref);
  const setRef = box.setRef;
  return <Animated.View ref={setRef} {...props} style={[style, nudge]} />;
});

/**
 * Nudges the rows next to a place on the page: `above` the row over it, `below`
 * the rows under it in order (each `{ px, waitMs }`).
 */
export function nudgeRowsAround(rect: Measured, above: { px: number; waitMs: number } | null, below: readonly { px: number; waitMs: number }[]) {
  const found: { row: NudgeRow; box: Measured }[] = [];
  let left = nudgeRows.size;
  if (!left) return;
  const done = () => {
    const mid = rect.y + rect.height / 2;
    const over = found.filter((f) => f.box.y + f.box.height / 2 < rect.y + 1).sort((a, b) => b.box.y - a.box.y);
    const under = found.filter((f) => f.box.y > mid && f.box.y + f.box.height / 2 > rect.y + rect.height - 1).sort((a, b) => a.box.y - b.box.y);
    // Only a row that really is the next one: a header or a card between them ends the run.
    const near = (a: Measured, b: Measured) => Math.abs(b.y - (a.y + a.height)) < 28;
    if (above && over[0] && near(over[0].box, rect)) over[0].row.nudge(above.px, above.waitMs);
    let last = rect;
    for (let i = 0; i < below.length && under[i]; i++) {
      if (!near(last, under[i].box)) break;
      under[i].row.nudge(below[i].px, below[i].waitMs);
      last = under[i].box;
    }
  };
  nudgeRows.forEach((row) =>
    row.measure((box) => {
      if (box) found.push({ row, box });
      if (--left === 0) done();
    })
  );
}

// ── Places a lifted sticker can be carried to (the Tomorrow header on Home) ──

/**
 * How the rows at a place look: a sticker carried there takes this look on the way (the mock's
 * white Tomorrow row). 'plain' is a row sticker with no fill of its own.
 */
export type PopLiftLook = 'plain';
type Place = {
  ref: React.RefObject<View | null>;
  gapPx: number;
  rowGapPx: number;
  look?: PopLiftLook;
  /** The id of the row a carried row `id` lands right under, or null for the top. */
  /** The row to land under, null for first under the line, undefined when the row does not go to this place. */
  after: React.RefObject<((id: string) => string | null | undefined) | undefined>;
};
const places = new Map<string, Place>();
const placeListeners = new Set<() => void>();
/**
 * Names a view as a place a lifted sticker can be carried to: it is put down
 * `gapPx` under it. `rowGapPx` is the room between two rows there, which is
 * how far the page closes up when the row leaves its old place. `after` picks
 * the row it lands under (its sorted place, Guy's pick); rows there say where
 * they are with `usePopLiftSlot`. With no `after` it lands first.
 */
export function usePopLiftPlace(
  name: string | null,
  gapPx: number,
  rowGapPx: number,
  look?: PopLiftLook,
  after?: (id: string) => string | null | undefined
) {
  const ref = React.useRef<View>(null);
  const afterRef = React.useRef(after);
  afterRef.current = after;
  React.useEffect(() => {
    if (!name) return;
    const place = { ref, gapPx, rowGapPx, look, after: afterRef };
    places.set(name, place);
    placeListeners.forEach((l) => l());
    return () => {
      if (places.get(name) === place) places.delete(name);
    };
  }, [name, gapPx, rowGapPx, look]);
  return ref;
}

// Rows at a place, by id, so a carried row can land right under one of them.
const slots = new Map<string, Map<string, React.RefObject<View | null>>>();
/**
 * One row at the place `name`: `ref` goes on the row's view. Draw a `PopLiftRoom`
 * named `${name}/${id}` right under it: it opens when a row is carried in under this one.
 */
export function usePopLiftSlot(name: string | null, id: string) {
  const ref = React.useRef<View>(null);
  React.useEffect(() => {
    if (!name) return;
    let at = slots.get(name);
    if (!at) slots.set(name, (at = new Map()));
    at.set(id, ref);
    return () => {
      if (at.get(id) === ref) at.delete(id);
    };
  }, [name, id]);
  return { ref };
}

/** A row at the place `place` (null: a plain row), with the room a row carried in under it opens. */
export function PopLiftSlot({ place, id, ids, children }: { place: string | null; id: string; ids?: readonly string[]; children: React.ReactNode }) {
  const { ref } = usePopLiftSlot(place, id);
  if (!place) return <>{children}</>;
  return (
    <>
      <View ref={ref} collapsable={false}>
        {children}
      </View>
      <PopLiftRoom name={`${place}/${id}`} ids={ids} />
    </>
  );
}

// Screens that can put a place on the page when a row is carried to it (a day line that is not there yet).
const callers = new Map<string, (id?: string) => boolean>();
/** The look a called place will have once it is up, so a carry there draws that look ahead. */
const callerLooks = new Map<string, PopLiftLook>();
/** `call` puts the place `name` on the page; it is asked when a row is carried there and the place is missing. */
export function usePopLiftPlaceCall(name: string | null, call: () => void, look?: PopLiftLook, takes?: (id: string) => boolean) {
  const callRef = React.useRef(call);
  callRef.current = call;
  const takesRef = React.useRef(takes);
  takesRef.current = takes;
  React.useEffect(() => {
    if (!name) return;
    // Only for a row that goes there: a row due later moves to another day, so its day line
    // is not put up (review: a Friday row carried to Tomorrow).
    const c = (id?: string) => {
      if (id && takesRef.current && !takesRef.current(id)) return false;
      callRef.current();
      return true;
    };
    callers.set(name, c);
    if (look) callerLooks.set(name, look);
    else callerLooks.delete(name);
    return () => {
      if (callers.get(name) === c) {
        callers.delete(name);
        callerLooks.delete(name);
      }
    };
  }, [name, look]);
}
/** The place `name`, asked onto the page if it is missing; null after `waitMs` with none. */
function placeFor(name: string, id: string | undefined, waitMs: number, then: (place: Place | null) => void) {
  const now = places.get(name);
  const call = callers.get(name);
  if (now || !call) return then(now ?? null);
  if (!call(id)) return then(null);
  let over = false;
  const done = (p: Place | null) => {
    if (over) return;
    over = true;
    placeListeners.delete(heard);
    clearTimeout(timer);
    // Laid out first, or it cannot be measured.
    if (p) requestAnimationFrame(() => requestAnimationFrame(() => then(p)));
    else then(null);
  };
  const heard = () => {
    const p = places.get(name);
    if (p) done(p);
  };
  placeListeners.add(heard);
  // A busy page can run this timer and the place's own effect in the same turn: look once more first.
  const timer = setTimeout(() => done(places.get(name) ?? null), waitMs);
}

/**
 * Asks the screen to put the place `name` up now if it is missing, ahead of the carry (the
 * screen's redraw can take a while on a busy phone, so it starts as the move is picked).
 */
export function callPopLiftPlace(name: string | undefined, id?: string) {
  if (name && !places.has(name)) callers.get(name)?.(id);
}

/** How long a carry waits for a screen to put a missing place up (its day line): a whole Home redraw on a busy phone. */
const PLACE_CALL_WAIT_MS = 1500;

// The room a place opens under itself for a sticker that is on its way to it, in px.
const placeRooms = new Map<string, SharedValue<number>>();
function roomOf(name: string): SharedValue<number> {
  let room = placeRooms.get(name);
  if (!room) placeRooms.set(name, (room = makeMutable(0)));
  return room;
}
/**
 * The style of an empty box under the place `name`: it opens as a sticker is
 * carried there (the mock's spring, rs 0.8, z 1), and is gone the moment the
 * row itself shows up.
 */
export function usePopLiftRoom(name: string | null, shut = false) {
  const room = name ? roomOf(name) : null;
  // `shut` is decided while drawing: the style is made again with it, so the room is gone in the
  // same draw as the row that fills it. A plain style beside an animated one lost to it (film 848k).
  return useAnimatedStyle(() => ({ height: room && !shut ? Math.max(0, room.value) : 0 }), [room, shut]);
}

// The room views on the page, by name: a sticker put down in one follows it while the page moves.
const roomViews = new Map<string, AnimatedRef<Animated.View>>();
/** The empty box under a place or a row that opens for a carried sticker (`usePopLiftRoom`). */
/**
 * The room a carried copy is put down in. `ids`: the rows drawn with it (its day's rows). When the
 * carried row is one of them, the row has come and the room is shut in the same draw, so the row
 * never shows under its copy (film 848h: two rows for 0.1 s, waiting on an effect to close it).
 */
export function PopLiftRoom({ name, ids }: { name: string | null; ids?: readonly string[] }) {
  const filled = !!name && !!landing && !!ids && ids.includes(landing.id);
  const style = usePopLiftRoom(name, filled);
  const ref = useAnimatedRef<Animated.View>();
  // The copy stops following before this draw takes the room's view away, so it never measures
  // a view that is gone (848j: that answered with another row's place).
  if (filled) landing?.freeze?.();
  // In the commit that draws the row, before the screen shows it: the copy is hidden by React
  // in the same frame (a setState in a layout effect is drawn before the frame).
  const handTo = filled ? landing : null;
  React.useLayoutEffect(() => {
    handTo?.hand?.();
  }, [handTo]);
  // The UI frame the row is mounted in: a layout animation's `entering` runs on the UI thread as
  // its view mounts, with the row in the same commit. React's layout effects ran 0.25 s after
  // the screen showed the row, and a measure of the gone room still answered its old place
  // (848q, 848r: the copy showed under Friday as the page jumped).
  const entering = React.useMemo(() => {
    const handed = handTo?.handed;
    if (!handed) return undefined;
    return () => {
      'worklet';
      handed.value = 1;
      return { initialValues: { opacity: 1 }, animations: { opacity: withTiming(1, { duration: 0 }) } };
    };
  }, [handTo]);
  React.useEffect(() => {
    if (!name) return;
    roomViews.set(name, ref);
    return () => {
      if (roomViews.get(name) === ref) roomViews.delete(name);
    };
  }, [name, ref]);
  // Shut by React in the row's own draw: an animated height lost to a plain one, and a changed
  // animated style came a frame or more after the row (848k, 848m: two rows for 0.1 s).
  // Keyed apart: the same Animated.View kept the room's animated height for 0.4 s after the row
  // came (848s: a row's gap above the row), and `entering` runs only on a real mount.
  if (filled) return <Animated.View key="shut" pointerEvents="none" entering={entering} style={SHUT} />;
  return <Animated.View key="room" ref={ref} pointerEvents="none" collapsable={false} style={style} />;
}
const SHUT = { height: 0 };

// A carried sticker stays where it was put down until the row itself shows up there.
let landing: {
  id: string;
  arrived: () => void;
  shown?: () => void;
  freeze?: () => void;
  hand?: () => void;
  handed?: SharedValue<number>;
} | null = null;
/** A row with this id has just come onto the page. */

// Rows that left their place on screen for another one (a carry to tomorrow), before the list
// has caught up: the place closes at once (PopRowLeave). The first row view that sees its id
// here owns it, so the row that later shows up in its new place is a plain row.
const goneRows = new Map<string, object | null>();
const goneListeners = new Set<() => void>();
/** Row `id` has left its place on screen. Forgotten when its old view goes, or after 8 s. */
// A row's place closes from here, with no draw in between: the close waited on a Home redraw
// and came 0.4 s after the copy had flown (848t, the mock closes it as the row lifts).
const carryStarts = new Map<string, () => void>();
/** Row `id`'s view says how its place closes at once when the row is carried off. */
export function registerPopRowCarry(id: string, start: () => void): () => void {
  carryStarts.set(id, start);
  return () => {
    if (carryStarts.get(id) === start) carryStarts.delete(id);
  };
}
export function notePopRowGone(id: string): void {
  if (goneRows.has(id)) return;
  carryStarts.get(id)?.();
  goneRows.set(id, null);
  goneListeners.forEach((l) => l());
  setTimeout(() => forgetPopRowGone(id), 8000);
}
export function forgetPopRowGone(id: string): void {
  if (!goneRows.delete(id)) return;
  goneListeners.forEach((l) => l());
}
/** Whether row `id` has left the place that `owner` (one row view) draws. */
export function usePopRowGone(id: string, owner: object): boolean {
  const read = React.useCallback(() => {
    if (!goneRows.has(id)) return false;
    if (goneRows.get(id) == null) goneRows.set(id, owner);
    return goneRows.get(id) === owner;
  }, [id, owner]);
  const subscribe = React.useCallback((l: () => void) => {
    goneListeners.add(l);
    return () => goneListeners.delete(l);
  }, []);
  const gone = React.useSyncExternalStore(subscribe, read, read);
  React.useEffect(() => () => { if (goneRows.get(id) === owner) forgetPopRowGone(id); }, [id, owner]);
  return gone;
}

export function notePopRowArrived(id: string | undefined) {
  if (!id || landing?.id !== id) return;
  const { arrived, shown } = landing;
  landing = null;
  // The room the copy sits in closes as the row mounts, so the row takes the copy's place
  // rather than showing under it (film 848c: the row showed twice, one under the other).
  shown?.();
  // The row has mounted but is not on the screen yet: the copy stays two more frames,
  // or the place showed empty for a frame between the two (phone frames, carry to Tomorrow).
  requestAnimationFrame(() => requestAnimationFrame(arrived));
}

// ── The page a sticker lands on can be asked to move, so the landing place is in view ──

let pageScroller: ((dy: number) => number) | null = null;
/** The screen's scroller: moves the page by `dy` if it can and answers how far it will go. */
export function setPopPageScroller(scroller: ((dy: number) => number) | null) {
  pageScroller = scroller;
  return () => {
    if (pageScroller === scroller) pageScroller = null;
  };
}

// ── A new thing flies out of the field it was typed in and is slapped onto the list ──

type SlapField = { rect: Measured; at: number };
let lastField: SlapField | null = null;
let held: { id: string; rect: Measured; release: () => void; timer: ReturnType<typeof setTimeout> } | null = null;
// How far the place of a row that is on its way has opened, 0 to 1, by the row's id.
const rooms = new Map<string, SharedValue<number>>();
const holdListeners = new Set<() => void>();
const tellHold = () => holdListeners.forEach((fn) => fn());

/** A sheet's field, measured as its words are sent off. */
export function notePopSlapField(rect: Measured) {
  lastField = { rect, at: Date.now() };
}

/**
 * The sheet that made `id`: it stays open until the row is ready to fly (or
 * `waitMs` has passed), then `release` closes it. False when there is no
 * field to fly from, so the caller closes at once.
 */
export function holdForPopSlap(id: string, release: () => void, waitMs = 600): boolean {
  if (!flyHosts.length || !lastField || Date.now() - lastField.at > 400) return false;
  if (held) {
    clearTimeout(held.timer);
    held.release();
  }
  const mine = {
    id,
    rect: lastField.rect,
    release,
    timer: setTimeout(() => {
      if (held !== mine) return;
      held = null;
      rooms.delete(id);
      tellHold();
      release();
    }, waitMs),
  };
  held = mine;
  lastField = null;
  rooms.set(id, makeMutable(0));
  tellHold();
  return true;
}

/** The place of row `id` while the row is on its way to it: how far it has opened. Null for any other row. */
export function usePopSlapRoom(id: string): SharedValue<number> | null {
  const read = React.useCallback(() => rooms.get(id) ?? null, [id]);
  return React.useSyncExternalStore(subscribeHold, read, read);
}

/** Row `id` has landed and settled: its place is a plain place again. */
export function endPopSlap(id: string) {
  if (rooms.delete(id)) tellHold();
}

/** The row with this id is on the page: the field it flies from, and the sheet's close. */
export function takePopSlap(id: string): { rect: Measured; room: SharedValue<number>; release: () => void } | null {
  if (!held || held.id !== id) return null;
  const { rect, release, timer } = held;
  clearTimeout(timer);
  held = null;
  return {
    rect,
    room: rooms.get(id) ?? makeMutable(0),
    release: () => {
      tellHold();
      release();
    },
  };
}

/** True while a sheet is held open for a sticker that is lifting off its field: the field hides its words. */
export function usePopSlapHeld(): boolean {
  return React.useSyncExternalStore(subscribeHold, readHeld, readHeld);
}
function subscribeHold(fn: () => void) {
  holdListeners.add(fn);
  return () => {
    holdListeners.delete(fn);
  };
}
const readHeld = () => !!held;

export interface FlySpec {
  /** The field the words lift off, in the window. */
  from: Measured;
  /** The place on the page the sticker lands in, in the window. */
  to: Measured;
  frame: PopRowFrame | null;
  /** The row, to draw on the flying sticker. */
  node: React.ReactNode;
  /** The sticker is off the field: the sheet can go and the list can make room. */
  onLifted: () => void;
  /** It has hit the page. */
  onLand: () => void;
  /**
   * It has settled: the row itself shows now. The flying copy stays on the page until the
   * row says it is drawn (`drawn`), so there is never a frame with neither.
   */
  onDone: (drawn: () => void) => void;
}
// Every host that can draw a flight, the last one mounted last. A sheet is its own
// native window above the app, so an open sheet has a host of its own: a sticker that
// lifts off a sheet's field is drawn in that sheet's window, over the sheet.
type FlyHost = (spec: FlySpec) => void;
const flyHosts: FlyHost[] = [];
/** Flies a sticker from a field to its place. False with no host. */
export function flyPopSticker(spec: FlySpec): boolean {
  const host = flyHosts[flyHosts.length - 1];
  if (!host) return false;
  host(spec);
  return true;
}
/** Moves the page so a place `y` down the window is in view. Answers how far the page will move. */
export function bringPopPlaceIntoView(y: number): number {
  const { viewTopPx, viewBottomPx } = POP_SLAP.field;
  const want = y - Math.max(viewTopPx, Math.min(viewBottomPx, y));
  return want && pageScroller ? pageScroller(want) : 0;
}

const TILTS = POP_LIFT.actTiltDeg;
const KICK = { ...springPhysics(POP_LIFT.kick), velocity: POP_LIFT.kickVelocity };
// An action sticker's drop is the shared sticker's medium one.
const ACT_DROP = POP_DROPS.m;
const ROOM = springPhysics(popSpring(0.8, 1));
const SETTLE = springPhysics(POP_LIFT.settle);
const MINE = springPhysics(POP_LIFT.mine);

const madeMine = new Map<string, number>();
/** How long a row waits for its new person to show, in ms. */
const MINE_WAIT_MS = 8000;

/** Row `id` was just made mine from a Pop move: its person's mark springs in when it shows (PopMineIn). */
export function notePopRowMine(id: string): void {
  const now = Date.now();
  madeMine.set(id, now);
  for (const [key, at] of madeMine) if (now - at > MINE_WAIT_MS) madeMine.delete(key);
}

function popRowMineDue(id: string): boolean {
  const at = madeMine.get(id);
  return at !== undefined && Date.now() - at <= MINE_WAIT_MS;
}

/** How long the mark keeps its moving box: the spring has long settled by then. */
const MINE_SETTLED_MS = 1400;

/**
 * A row's person mark. When the row was just made mine (notePopRowMine) and its person changes,
 * the mark springs in from nothing. At any other time it is a plain box.
 *
 * The spring gets a box of its own that is put on the page with the new mark, starting at
 * nothing. Springing the box that was already there did nothing on a phone: the redraw that
 * brings the new mark puts an existing animated box back to its first style. For the same
 * reason the moving box is swapped for a plain one once the spring has settled.
 */
export function PopMineIn({ id, who, children }: { id: string; who: string | null | undefined; children: React.ReactNode }) {
  const { pop } = useThemeMaterial();
  const still = useStillMotion();
  // Decided while drawing, so the new mark's very first frame is already in the moving box.
  const [now, setNow] = React.useState(() => ({ who, springs: !!who && pop && !still && popRowMineDue(id), run: 0 }));
  if (now.who !== who) setNow({ who, springs: !!who && pop && !still && popRowMineDue(id), run: now.run + 1 });
  const springs = now.springs && now.who === who;
  React.useEffect(() => {
    if (!springs) return;
    madeMine.delete(id);
    const done = setTimeout(() => setNow((n) => (n.springs ? { ...n, springs: false } : n)), MINE_SETTLED_MS);
    return () => clearTimeout(done);
  }, [springs, id, now.run]);
  if (!springs) return <View>{children}</View>;
  return <MineSpring key={now.run}>{children}</MineSpring>;
}

function MineSpring({ children }: { children: React.ReactNode }) {
  const t = useSharedValue(0);
  const started = React.useRef(false);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: Math.max(0, t.value) }] }));
  return (
    <Animated.View
      style={style}
      onLayout={() => {
        if (started.current) return;
        started.current = true;
        // Set going once it is on the screen, two frames into the UI thread's own run, so it is
        // not spent while the row is still being put on the screen.
        runOnUI(() => {
          'worklet';
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              t.value = withSpring(1, MINE);
            });
          });
        })();
      }}
    >
      {children}
    </Animated.View>
  );
}
const ACT = springPhysics(POP_LIFT.act);
const SINK_DOWN = springPhysics(POP_PRESS.down);
const SINK_UP = springPhysics(POP_PRESS.up);
const EASE_OUT = Easing.bezier(0.16, 1, 0.3, 1);
const EASE_IN = Easing.bezier(0.4, 0, 1, 1);
const EASE_IO = Easing.bezier(0.45, 0, 0.55, 1);

/**
 * An open peel line: a touch anywhere else on the page puts it away and does nothing more
 * (the mock's page pointerdown: "a touch anywhere else puts an open line away"). The host
 * covers the window round the row's rect, so the row and its commands still take their taps.
 */
export interface PeelCatch {
  rect: { x: number; y: number; width: number; height: number };
  close: () => void;
}
let peelCatch: PeelCatch | null = null;
let peelCatchListener: ((next: PeelCatch | null) => void) | null = null;
/** Set the open line's catch, or clear it (`null`). Clearing a catch that is not `owner`'s does nothing. */
export function setPopPeelCatch(next: PeelCatch | null, owner?: () => void): void {
  if (!next && owner && peelCatch && peelCatch.close !== owner) return;
  peelCatch = next;
  peelCatchListener?.(next);
}

function PeelCatchLayer() {
  const [on, setOn] = React.useState<PeelCatch | null>(peelCatch);
  React.useEffect(() => {
    peelCatchListener = setOn;
    return () => {
      peelCatchListener = null;
    };
  }, []);
  const win = useWindowDimensions();
  if (!on) return null;
  const { x, y, width, height } = on.rect;
  const take = () => {
    const was = peelCatch;
    setPopPeelCatch(null);
    was?.close();
  };
  // Four pieces round the row: above, below, left and right of it.
  const parts = [
    { left: 0, top: 0, width: win.width, height: Math.max(0, y) },
    { left: 0, top: y + height, width: win.width, height: Math.max(0, win.height - y - height) },
    { left: 0, top: y, width: Math.max(0, x), height },
    { left: x + width, top: y, width: Math.max(0, win.width - x - width), height },
  ];
  return (
    <>
      {parts.map((p, i) => (
        <View
          key={i}
          testID="pop-peel-catch"
          style={{ position: 'absolute', ...p }}
          onStartShouldSetResponder={() => true}
          onResponderGrant={take}
        />
      ))}
    </>
  );
}

export function PopLiftHost() {
  const [spec, setSpec] = React.useState<LiftSpec | null>(null);
  const [run, setRun] = React.useState(0);
  React.useEffect(() => {
    listener = (next) => {
      setSpec(next);
      setRun((n) => n + 1);
    };
    return () => {
      listener = null;
    };
  }, []);
  return (
    <>
      <PeelCatchLayer />
      {spec && <Lift key={`lift${run}`} spec={spec} onDone={() => setSpec(null)} />}
      <PopFlyHost />
    </>
  );
}

/**
 * Draws a sticker's flight from a field to its place, over everything in its
 * window. The app's root has one, and so has every open sheet. `onBusy` says
 * when a flight starts and ends, so a sheet keeps its window until the
 * sticker has landed.
 */
export function PopFlyHost({ onBusy, onLift }: { onBusy?: (busy: boolean) => void; onLift?: () => void }) {
  // `onBusy(true)` comes when a flight is asked for. `onLift` comes as the sticker is first drawn
  // and starts to lift: it is off the field POP_SLAP.field.liftMs later.
  const lift = React.useRef(onLift);
  lift.current = onLift;
  const lifting = React.useCallback(() => lift.current?.(), []);
  const [fly, setFly] = React.useState<FlySpec | null>(null);
  const [run, setRun] = React.useState(0);
  const busy = React.useRef(onBusy);
  busy.current = onBusy;
  React.useEffect(() => {
    const host: FlyHost = (next) => {
      busy.current?.(true);
      setFly(next);
      setRun((n) => n + 1);
    };
    flyHosts.push(host);
    return () => {
      const at = flyHosts.indexOf(host);
      if (at >= 0) flyHosts.splice(at, 1);
    };
  }, []);
  const done = React.useCallback(() => {
    setFly(null);
    busy.current?.(false);
  }, []);
  return fly ? <Fly key={`fly${run}`} spec={fly} onDone={done} onStart={lifting} /> : null;
}

/** A sticker on its way from a field to its place on the page (the mock's addItem and land). */
function Fly({ spec, onDone, onStart }: { spec: FlySpec; onDone: () => void; onStart: () => void }) {
  const { from, to, frame, node } = spec;
  const night = useThemeMaterial().scheme === 'dark';
  const ink = frame?.ink ?? (night ? VAPOR.ink : POP_INK);
  const sticker = React.useMemo(() => flattenKeeping(frame?.sticker).flat, [frame?.sticker]);
  const own = parseHardShadow(sticker.boxShadow);
  const dropX = own?.dx ?? 3;
  const dropY = own?.dy ?? 4;
  const root = React.useRef<View>(null);
  const [origin, setOrigin] = React.useState<{ x: number; y: number } | null>(null);
  // Off the field (0 to 1), over the page (0 to 1), onto it (0 to 1), then the squash and the shadow.
  const off = useSharedValue(0);
  const over = useSharedValue(0);
  const on = useSharedValue(0);
  const squash = useSharedValue(1);
  const landed = useSharedValue(0);
  const landDrop = useSharedValue(0);
  const dx0 = from.x + from.width / 2 - (to.x + to.width / 2);
  const dy0 = from.y + from.height / 2 - (to.y + to.height / 2);
  const sc0 = Math.min(1, from.width / Math.max(1, to.width));

  React.useEffect(() => {
    if (!origin) return;
    const { liftMs, flyMs } = POP_SLAP.field;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const later = (fn: () => void, ms: number) => timers.push(setTimeout(fn, ms));
    const hitAt = liftMs + flyMs + POP_SLAP.hitMs;
    onStart();
    off.value = withTiming(1, { duration: liftMs, easing: EASE_OUT });
    // The hit is set going now, on the UI thread's clock: the page behind is drawing the new row
    // and a timer here can be a second late.
    landed.value = withDelay(hitAt, withTiming(1, { duration: 0 }));
    squash.value = withDelay(hitAt, withTiming(0, { duration: POP_SLAP.squashMs, easing: Easing.linear }));
    landDrop.value = withDelay(hitAt, withSpring(1, springPhysics(POP_SLAP.land.shadow)));
    over.value = withDelay(liftMs, withTiming(1, { duration: flyMs, easing: EASE_IO }));
    on.value = withDelay(liftMs + flyMs, withTiming(1, { duration: POP_SLAP.hitMs, easing: EASE_IN }));
    // How far it got: 0 on the field, 1 lifted, 2 landed, 3 settled.
    let stage = 0;
    // Takes this copy off the page, once, and never after it has gone (a later flight may be on by then).
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      onDone();
    };
    later(() => {
      stage = 1;
      spec.onLifted();
    }, liftMs);
    later(() => {
      stage = 2;
      haptics.pop();
      const { belowPx, belowStepMs, abovePx } = POP_SLAP.land;
      nudgeRowsAround(to, { px: abovePx, waitMs: 0 }, belowPx.map((px, i) => ({ px, waitMs: belowStepMs * i })));
      spec.onLand();
    }, hitAt);
    later(() => {
      stage = 3;
      spec.onDone(end);
      // A row that never says so does not keep the copy for good.
      later(end, 1500);
    }, hitAt + 520);
    return () => {
      ended = true;
      timers.forEach(clearTimeout);
      // Its window went away under it (a sheet that is taken off the screen whole): the row
      // must still show and the sheet must still be let go, so the rest is told at once.
      if (stage < 1) spec.onLifted();
      if (stage < 2) spec.onLand();
      if (stage < 3) spec.onDone(() => {});
    };
    // Once, when the host knows where it is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!origin]);

  const stickerStyle = useAnimatedStyle(() => {
    const a = off.value;
    const b = over.value;
    const c = on.value;
    const arc = Math.sin(Math.PI * b);
    const size = (sc0 + (POP_SLAP.fromScale - sc0) * a + POP_SLAP.field.arcScale * arc) * (1 - c) + c;
    const q = squash.value;
    const qx = landed.value ? (q > 0.65 ? 1.012 + ((q - 0.65) / 0.35) * (POP_SLAP.squashX - 1.012) : 1 + (q / 0.65) * 0.012) : 1;
    const qy = landed.value ? (q > 0.65 ? 0.985 - ((q - 0.65) / 0.35) * (0.985 - POP_SLAP.squashY) : 1 - (q / 0.65) * 0.015) : 1;
    return {
      opacity: Math.min(1, a / POP_SLAP.field.fadeBy),
      transform: [
        { translateX: dx0 * (1 - b) },
        { translateY: dy0 * (1 - b) - POP_SLAP.field.arcPx * arc },
        { rotate: `${(POP_SLAP.fromTiltDeg * a + (POP_SLAP.hitTiltDeg - POP_SLAP.fromTiltDeg) * b) * (1 - c)}deg` },
        { scaleX: size * qx },
        { scaleY: size * qy },
      ],
    };
  });
  const shadowStyle = useAnimatedStyle(() => {
    const sh = landed.value ? Math.max(0, landDrop.value) : POP_SLAP.field.shadow * off.value * (1 - on.value);
    return { transform: [{ translateX: dropX * sh }, { translateY: dropY * sh }] };
  });
  const corners = frame?.sticker ? cornersOf(sticker) : { borderRadius: 16 };
  const left = to.x - (origin?.x ?? 0);
  const top = to.y - (origin?.y ?? 0);
  return (
    <View
      ref={root}
      onLayout={() => root.current?.measureInWindow((x, y) => setOrigin({ x, y }))}
      pointerEvents="none"
      style={FILL}
    >
      {origin && (
        <Animated.View style={[{ position: 'absolute', left, top, width: to.width, height: to.height }, stickerStyle]}>
          <Animated.View style={[FILL, corners, { backgroundColor: own?.color ?? ink }, shadowStyle]} />
          {node}
        </Animated.View>
      )}
      {origin && (
        <View style={{ position: 'absolute', left, top, width: to.width, height: to.height }}>
          <InkDust width={to.width} height={to.height} colour={ink} shape={{ ...POP_LIFT.dust, count: POP_SLAP.land.dustCount }} waitMs={POP_SLAP.field.liftMs + POP_SLAP.field.flyMs + POP_SLAP.hitMs} />
        </View>
      )}
    </View>
  );
}

function Lift({ spec, onDone }: { spec: LiftSpec; onDone: () => void }) {
  const { rect, frame, node, acts, waitFor } = spec;
  const material = useThemeMaterial();
  const night = material.scheme === 'dark';
  const still = useStillMotion();
  // A lift drawn ahead waits for the pop. It shows on the UI thread's frame of the pop
  // (`shownStyle`), and its moves start as soon as the JS thread hears of it.
  const [going, setGoing] = React.useState(!waitFor);
  useAnimatedReaction(
    () => (waitFor ? waitFor.value > 0 : true),
    (on, was) => {
      if (on && !was) runOnJS(setGoing)(true);
    },
    [waitFor]
  );
  // Never fully 0 while it waits, so the phone has really drawn it by the pop.
  // 1 once its row has come: the copy goes at once (the row is drawn in its room in that draw).
  // Every style reads `liftDrawn`: a React redraw of the lift put an animated box back to its
  // first answer (opacity 1), so the copy showed again after its row came (848o: under Friday).
  const { drawn: liftDrawn, onScreen: liftOnScreen } = useRedrawOnScreen();
  React.useEffect(() => liftOnScreen());
  const handed = useSharedValue(0);
  const [handedDrawn, setHandedDrawn] = React.useState(false);
  const shownStyle = useAnimatedStyle(
    () => ({ opacity: (liftDrawn.value, handed.value ? 0 : !waitFor || waitFor.value > 0 ? 1 : 0.005) }),
    [waitFor]
  );
  const win = useWindowDimensions();
  const ink = frame?.ink ?? (night ? VAPOR.ink : POP_INK);
  // The sticker's own hard shadow: its size, colour and corners, as the row draws it.
  const sticker = React.useMemo(() => flattenKeeping(frame?.sticker).flat, [frame?.sticker]);
  const own = parseHardShadow(sticker.boxShadow);
  const dropX = own?.dx ?? 3;
  const dropY = own?.dy ?? 4;
  const dropColour = own?.color ?? ink;

  // The host's own place in the window: the row's box was measured there.
  const root = React.useRef<View>(null);
  const [origin, setOrigin] = React.useState({ x: 0, y: 0 });
  const onRootLayout = React.useCallback(() => {
    root.current?.measureInWindow((x, y) => setOrigin((was) => (was.x === x && was.y === y ? was : { x, y })));
  }, []);
  const left = rect.x - origin.x;
  const top = rect.y - origin.y;

  // -1 pressed flat on its shadow, 0 at rest, 1 lifted off the page.
  const up = useSharedValue(still ? 1 : -(spec.pressed ?? 0));
  // How far the pen line has run through the words of a row that is being stamped.
  const pen = useSharedValue(0);
  const wobble = useSharedValue(0);
  // The moves go back into the row.
  const gone = useSharedValue(0);
  const hover = useSharedValue(-1);
  // Peeling off the page: the corner lifts, then it flies.
  const peel = useSharedValue(0);
  const fly = useSharedValue(0);
  const flyFar = useSharedValue(0);
  // Carried to another place: on the way (0 to 1), how far down that is, then put down.
  const carry = useSharedValue(0);
  const carryFrom = useSharedValue(1);
  const carryDy = useSharedValue(0);
  // Once put down, the sticker follows its room while the page moves under it (a card above goes,
  // the list re-sorts) until the row itself shows up there.
  const followDy = useSharedValue(0);
  const following = useSharedValue(0);
  const frozen = useSharedValue(0);
  React.useEffect(() => () => void (following.value = 0), [following]);
  const land = useSharedValue(0);
  const landed = useSharedValue(0);
  const squash = useSharedValue(1);
  const landDrop = useSharedValue(0);
  const [stamping, setStamping] = React.useState(false);
  const [dust, setDust] = React.useState<'pop' | 'land' | null>(null);
  const landAt = React.useRef(0);
  // A redraw of the copy (its dust mounting, a look) can put its animated boxes back to their
  // first look on a phone (film 848f: the landed copy jumped back up, yellow, for 600 ms):
  // every style reads `drawn`, and is worked out again after each redraw is on the screen.
  const busy = React.useRef(false);
  const moved = React.useRef(false);
  const hovered = React.useRef(-1);
  const boxes = React.useRef<(LayoutRectangle | null)[]>([]);
  const timers = React.useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = (fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms));
  };
  React.useEffect(
    () => () => {
      timers.current.forEach(clearTimeout);
      landing = null;
    },
    []
  );

  React.useEffect(() => {
    if (!going || still) return;
    setDust('pop');
    up.value = withSpring(1, KICK);
    // One last wobble of the shake that dies out.
    wobble.value = withSequence(withTiming(1, { duration: 0 }), withSpring(0, springPhysics(POP_LIFT.wobble)));
    const { abovePx, belowPx, nextPx, nextWaitMs } = POP_LIFT.nudge;
    nudgeRowsAround(rect, { px: abovePx, waitMs: 0 }, [
      { px: belowPx, waitMs: 0 },
      { px: nextPx, waitMs: nextWaitMs },
    ]);
    const off = setTimeout(() => setDust((was) => (was === 'pop' ? null : was)), POP_LIFT.dust.ms + 60);
    return () => clearTimeout(off);
    // Once, as the row lifts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [going]);

  // The line of moves sits above the row, or below one that is near the top.
  const barTop = top > POP_LIFT.barFlipPx ? top - POP_LIFT.barRisePx : top + rect.height + POP_LIFT.barDropPx;
  const cx = left + rect.width / 2;
  const cy = top + rect.height / 2;
  const [bar, setBar] = React.useState<LayoutRectangle | null>(null);
  const [laid, setLaid] = React.useState(0);

  const closed = React.useRef(false);
  // Replaced by another lift (a second row held) before it closed: its row is told, or it stays
  // hidden, and a room it opened shuts (review: a row left gone for good).
  const openRoom = React.useRef<SharedValue<number> | null>(null);
  const specRef = React.useRef(spec);
  specRef.current = spec;
  // A lift drawn ahead and cancelled before it showed is not closed here: its row eases down
  // on its own (review: onClosed stopped the hold's unwind, the row snapped flat).
  const shownRef = React.useRef(going);
  shownRef.current = going;
  React.useEffect(
    () => () => {
      if (closed.current || !shownRef.current) return;
      closed.current = true;
      if (openRoom.current) openRoom.current.value = 0;
      specRef.current.onClosed(false);
    },
    []
  );
  const close = React.useCallback(
    (wentAway: boolean) => {
      // Once: a landing can end from the row's arrival and from its fallback timer.
      if (closed.current) return;
      closed.current = true;
      spec.onClosed(wentAway);
      onDone();
    },
    [spec, onDone]
  );
  const closeBack = React.useCallback(() => close(false), [close]);

  const actsOut = React.useCallback(() => {
    gone.value = withTiming(1, { duration: POP_LIFT.actsOutMs, easing: EASE_IN });
  }, [gone]);

  const drop = React.useCallback(() => {
    if (busy.current) return;
    busy.current = true;
    actsOut();
    if (still) return close(false);
    up.value = withSpring(0, SETTLE, (finished) => {
      'worklet';
      if (finished) runOnJS(closeBack)();
    });
  }, [actsOut, close, closeBack, still, up]);
  // Back puts a lifted row down again: without this it closed the app and left the row hidden.
  React.useEffect(() => {
    if (!going) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      drop();
      return true;
    });
    return () => sub.remove();
  }, [drop, going]);

  const closeGone = React.useCallback(() => close(true), [close]);
  // A sticker comes off the page: a corner lifts, then it is gone. The whole move is set going
  // at once on the UI thread, `waitMs` ahead: what the move does to the list (a write that can
  // hold the JS thread for seconds) must not hold the sticker on the page.
  const peelOff = React.useCallback(
    (waitMs: number) => {
      flyFar.value = win.width + POP_LIFT.peelPastPx;
      peel.value = withDelay(waitMs, withTiming(1, { duration: POP_LIFT.peelLiftMs, easing: EASE_OUT }));
      fly.value = withDelay(
        waitMs + POP_LIFT.peelLiftMs,
        withTiming(1, { duration: POP_LIFT.peelFlyMs, easing: EASE_IN }, (finished) => {
          'worklet';
          if (finished) runOnJS(closeGone)();
        })
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [closeGone, win.width]
  );

  const pick = React.useCallback(
    (act: LiftAct) => {
      if (busy.current) return;
      busy.current = true;
      haptics.commit();
      const leave = still ? undefined : act.leave;
      later(() => {
        actsOut();
        if (leave === 'stamp') {
          // It drops back, gets stamped, and the stamped sticker peels off (the stamp's hit runs the move).
          up.value = withSpring(0, SETTLE);
          setStamping(true);
          // The pen line runs through the words as the stamp sets off.
          pen.value = withTiming(1, { duration: POP_LIFT.pen.ms, easing: Easing.linear });
          // The whole of the rest is on the UI thread's clock from here: the stamp's hit, the wait, the peel.
          peelOff(POP_LIFT.stampWaitMs + DONE_STAMP.slamMs * DONE_STAMP.hitAt + POP_LIFT.stampHoldMs);
          return;
        }
        if (leave === 'carry') {
          const go = (place: Place | null, roomName: string | null, toY: number | null, closes = 0) => {
            // With its place on the page it is put down there. With none (the page shows
            // no such day and cannot put one up) it is carried off the foot of the page the same way.
            // A copy that follows its room has the room's moves added (below), the old place's
            // close among them, so the close is not also taken off here.
            const follows = toY != null && !!roomName && roomViews.has(roomName);
            const dy = toY == null ? win.height - top + 40 : toY - top + (follows ? closes : 0);
            // Its old place closes as it goes.
            if (spec.id) notePopRowGone(spec.id);
            // And its new one opens where it lands.
            const room = toY != null && roomName && place ? roomOf(roomName) : null;
            if (room) room.value = withSpring(rect.height + place!.rowGapPx, ROOM);
            openRoom.current = room;
            carryFrom.value = up.value;
            carryDy.value = dy;
            carry.value = withTiming(1, { duration: POP_LIFT.carryMs, easing: EASE_IO });
            const hitAt = POP_LIFT.carryMs + POP_LIFT.carryLandMs;
            const end = () => {
              following.value = 0;
              if (room) room.value = 0;
              close(true);
            };
            if (toY != null) {
              // The landing runs on the UI thread's clock from here: a busy JS thread (the page
              // drawing the moved row) put the hit seconds late (film 848f: 5 s).
              land.value = withDelay(POP_LIFT.carryMs, withTiming(1, { duration: POP_LIFT.carryLandMs, easing: EASE_IN }));
              landed.value = withDelay(hitAt, withTiming(1, { duration: 0 }));
              squash.value = withDelay(hitAt, withTiming(0, { duration: POP_SLAP.squashMs, easing: Easing.linear }));
              landDrop.value = withDelay(hitAt, withSpring(1, SETTLE));
              // The real row can mount before the JS side hears of the hit: it is known from now.
              // The row mounts where the copy's room was, and the room closes under it: the copy stops
              // following first, so for its last frames it sits on the row, not one row lower (film 848e).
              const shown = () => {
                following.value = 0;
                handed.value = 1;
                setHandedDrawn(true);
                if (room) room.value = 0;
              };
              if (spec.id) landing = { id: spec.id, arrived: end, shown, freeze: () => {
                // The row is drawn in the room in this draw: the copy stops following, so it never
                // measures a place between two draws. It is hidden only once that draw is committed
                // (`hand`, or the follow loop seeing its room go): a draw can come long before it is
                // on the screen (848p: freeze ran 1.5 s early).
                frozen.value = 1;
              }, hand: () => {
                handed.value = 1;
                setHandedDrawn(true);
              }, handed };
              // The dust waits on the UI clock for the hit too (a JS timer put it 1.3 s late, 848l),
              // from when it is drawn: the time it took to draw is taken off (0.3 s late, 848m).
              landAt.current = Date.now() + hitAt;
              setDust('land');
              // From where its room is now, when the place was measured: if the page moves under it
              // (the Now card goes), the copy moves with its room, on the UI thread.
              const view = roomName ? roomViews.get(roomName) : undefined;
              if (view) {
                runOnUI(() => {
                  'worklet';
                  following.value = 1;
                  frozen.value = 0;
                  let base: number | null = null;
                  let last: number | null = null;
                  const step = () => {
                    if (!following.value) return;
                    // From where the room was when the place was measured: everything that moves it
                    // after (the old place closing, an empty day's line going, the page moving) is
                    // taken from the room itself. A guess at the close aimed the copy over the
                    // line's words (848m). One frame's answer far off the last (a view between
                    // two draws) is let pass (848k: the copy dipped to the foot of the screen).
                    const m = measure(view);
                    // Its row has been drawn (React saw it): the copy holds still, and goes in the
                    // UI frame its room is gone or moves, which is the frame the row is on the
                    // screen. React's draw and its layout effects came 0.25 s to 1.5 s apart from
                    // that frame (848p, 848q: the copy showed under Friday as the page jumped).
                    if (frozen.value) {
                      if (!m || m.height < 0 || last == null || Math.abs(m.pageY - last) > 0.5) {
                        handed.value = 1;
                        following.value = 0;
                        return;
                      }
                      requestAnimationFrame(step);
                      return;
                    }
                    if (m && m.height >= 0) {
                      last = m.pageY;
                      if (base == null) base = m.pageY;
                      else {
                        const next = m.pageY - base;
                        if (Math.abs(next - followDy.value) < 240) followDy.value = next;
                      }
                    }
                    requestAnimationFrame(step);
                  };
                  requestAnimationFrame(step);
                })();
              }
            }
            later(() => {
              if (toY == null) {
                act.onPress();
                return close(true);
              }
              later(() => {
                // It hits the page: it squashes, its shadow springs open, the rows under it get a nudge.
                haptics.pop();
                const at = { x: rect.x, y: rect.y + dy, width: rect.width, height: rect.height };
                nudgeRowsAround(at, { px: -3, waitMs: 0 }, [0, 1, 2, 3].map((i) => ({ px: 5 - i, waitMs: 28 * i })));
                act.onPress();
                later(end, 1500);
              }, POP_LIFT.carryLandMs);
            }, POP_LIFT.carryMs);
          };
          const to = act.carryTo;
          if (!to) return go(null, null, null);
          placeFor(to, spec.id, PLACE_CALL_WAIT_MS, (place) => {
            if (!place) return go(null, null, null);
            // Its sorted place: right under one of the rows there, or first under the line.
            // Undefined: the row goes to another day (or the place is on a screen that does not
            // show it), so it is carried off the foot of the page.
            const said = spec.id ? place.after.current?.(spec.id) : null;
            if (said === undefined && place.after.current) return go(null, null, null);
            const after = said ?? null;
            const row = after ? slots.get(to)?.get(after)?.current : null;
            const view = row ?? place.ref.current;
            if (!view) return go(null, null, null);
            view.measureInWindow((_x, y, _w, height) => {
              // Its old place closes as it goes, so everything under that place moves up by it.
              const closes = y > rect.y ? rect.height + STICKER_ROOM + place.rowGapPx : 0;
              const gapPx = row ? place.rowGapPx : place.gapPx;
              go(place, row ? `${to}/${after}` : to, y - origin.y + height + gapPx + 1 - closes, closes);
            });
          });
          return;
        }
        // The move starts as the sticker drops back, not once the drop has come to rest. Opening a sheet
        // (More, Comment) takes the JS thread a second on a phone, and the settle spring only reports
        // done about a second after the pick: waiting for it put that second in front of every sheet
        // (Guy, Dec 21: "pressing More ... takes a significant time to load", 2 s tap to sheet). The drop
        // runs on the UI thread, so the sheet's work does not hold it up.
        act.onPress();
        if (still) return close(false);
        up.value = withSpring(0, SETTLE, (finished) => {
          'worklet';
          if (finished) runOnJS(closeBack)();
        });
      }, POP_LIFT.pickWaitMs);
    },
    // The shared values are stable; the rest is read as the move is picked.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [actsOut, close, still, win.height, top, rect, origin.y, spec.id]
  );

  // The finger that held the row: over a move it presses it, and letting go there picks it.
  React.useEffect(() => {
    handle = {
      hover: (x, y) => {
        if (busy.current || !bar) return;
        moved.current = true;
        const px = x - origin.x - bar.x;
        const py = y - origin.y - bar.y;
        const reach = POP_LIFT.actReachPx;
        let hit = -1;
        boxes.current.forEach((b, i) => {
          if (b && px > b.x - reach.x && px < b.x + b.width + reach.x && py > b.y - reach.y && py < b.y + b.height + reach.y) hit = i;
        });
        if (hit !== hovered.current) {
          hovered.current = hit;
          hover.value = hit;
          if (hit >= 0) haptics.select();
        }
      },
      release: () => {
        if (busy.current) return;
        const at = hovered.current;
        if (at >= 0 && acts[at]) pick(acts[at]);
        else if (moved.current) drop();
      },
    };
    return () => {
      handle = null;
    };
  }, [acts, bar, drop, hover, origin.x, origin.y, pick]);
  // A move chosen before the lift runs as soon as the row is up.
  React.useEffect(() => {
    if (going && spec.pickNow) pick(spec.pickNow);
    // Once, as it goes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [going]);

  // How far the sticker is up, with the arc of a carry on top.
  const lift = useDerivedValue(() =>
    carry.value > 0 ? carryFrom.value + (POP_LIFT.carryUp - carryFrom.value) * Math.sin(Math.PI * carry.value) : up.value
  );
  const scrimStyle = useAnimatedStyle(() => ({ opacity: (liftDrawn.value, Math.max(0, Math.min(1, lift.value)) * (1 - landed.value)) }));
  const stickerStyle = useAnimatedStyle(() => {
    liftDrawn.value;
    const u = Math.max(0, lift.value);
    const d = Math.min(0, lift.value);
    const k = 1 - land.value;
    const c = carry.value;
    const lean = c > 0 ? POP_LIFT.tiltDeg + (POP_LIFT.carryTiltDeg - POP_LIFT.tiltDeg) * c : POP_LIFT.tiltDeg * u;
    const q = squash.value;
    // The squash of a landing: 1.035 by 0.92 at the hit, 1.012 by 0.985 a third in, then its own shape.
    const qx = landed.value ? (q > 0.65 ? 1.012 + ((q - 0.65) / 0.35) * 0.023 : 1 + (q / 0.65) * 0.012) : 1;
    const qy = landed.value ? (q > 0.65 ? 0.985 - ((q - 0.65) / 0.35) * 0.065 : 1 - (q / 0.65) * 0.015) : 1;
    return {
      transform: [
        { translateX: (-POP_LIFT.risePx.x * u - dropX * d) * k },
        {
          translateY:
            (-POP_LIFT.risePx.y * u - dropY * d) * k +
            // The room's moves come in over the flight, so the copy is aimed where the room is at the landing.
            (carryDy.value + followDy.value) * c -
            POP_LIFT.carryArcPx * Math.sin(Math.PI * c),
        },
        { rotate: `${lean * k + wobble.value * POP_LIFT.wobbleDeg}deg` },
        { scaleX: (1 + (POP_LIFT.scale - 1) * u * k) * qx },
        { scaleY: (1 + (POP_LIFT.scale - 1) * u * k) * qy },
      ],
    };
  });
  // The peel-off is a move of its own round the sticker's bottom left corner, on a box of its
  // own, so it can be set going ahead of time while the sticker still settles about its centre.
  const peelStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: (liftDrawn.value, flyFar.value * fly.value) },
      { translateY: -POP_LIFT.peelLiftPx * peel.value - POP_LIFT.peelRisePx * fly.value },
      { rotate: `${POP_LIFT.peelLiftTiltDeg * peel.value + POP_LIFT.peelSpinDeg * fly.value}deg` },
      { scale: 1 + POP_LIFT.peelLiftScale * peel.value },
    ],
  }));
  // The shadow the sticker throws: longer the further it is off the page.
  const shadowStyle = useAnimatedStyle(() => {
    liftDrawn.value;
    const u = Math.max(0, lift.value);
    const d = Math.min(0, lift.value);
    const rest = Math.max(0, 1 + POP_LIFT.shadowGrow * u + d);
    const sh = landed.value ? Math.max(0, landDrop.value) : (rest + (POP_LIFT.peelShadow - rest) * peel.value) * (1 - land.value);
    return { transform: [{ translateX: dropX * sh }, { translateY: dropY * sh }] };
  });

  const landPlace = useLandPlace(carryDy, followDy, liftDrawn);
  // The look of the place a move carries the sticker to, drawn ahead under a face of its own.
  const [carryLook] = React.useState<{ fill: string; drop: string } | null>(() => {
    // A swipe's carry comes with no stickers (pickNow): its own move is where it goes.
    const to = [spec.pickNow, ...acts].find((a) => a?.leave === 'carry' && a.carryTo)?.carryTo;
    // 'plain': the fill and drop a row sticker with no fill of its own has (useSketchBox).
    // A place not up yet (no Tomorrow line: the screen puts it up at the pick) has the look its screen said.
    return to && (places.get(to)?.look ?? callerLooks.get(to)) === 'plain' ? { fill: night ? VAPOR.panel : '#FFFFFF', drop: ink } : null;
  });
  // It turns on the UI thread's clock (a JS timer was 400 ms late, film 848j).
  const lookAt = POP_LIFT.carryLookMs / POP_LIFT.carryMs;
  const lookStyle = useAnimatedStyle(() => ({ opacity: (liftDrawn.value, carry.value >= lookAt || land.value > 0 ? 1 : 0) }));
  const plain = !frame || frame.flat || !frame.sticker;
  const face = plain ? (
    <View
      style={{
        flex: 1,
        justifyContent: 'center',
        backgroundColor: night ? VAPOR.panel : '#FFFFFF',
        borderColor: ink,
        borderWidth: 2.5,
        borderRadius: 16,
        overflow: 'hidden',
      }}
    >
      {node}
    </View>
  ) : (
    <PopRowFace frame={{ ...frame, flat: true }} press={null}>
      {node}
    </PopRowFace>
  );
  const corners = frame?.sticker ? cornersOf(sticker) : { borderRadius: 16 };
  const penned = <PopPenLineContext.Provider value={pen}>{face}</PopPenLineContext.Provider>;
  const lookFace = !carryLook ? null : plain ? (
    <View style={{ flex: 1, justifyContent: 'center', backgroundColor: carryLook.fill, borderColor: ink, borderWidth: 2.5, borderRadius: 16, overflow: 'hidden' }}>{node}</View>
  ) : (
    <PopRowFace frame={{ ...frame, flat: true, sticker: { ...sticker, backgroundColor: carryLook.fill } }} press={null}>
      {node}
    </PopRowFace>
  );

  return (
    // Hidden by React once its row is drawn: an animated opacity came back at its first answer for
    // two frames when the page redrew (848p: the copy showed under Friday after `handed`).
    <View pointerEvents={handedDrawn ? 'none' : 'box-none'} style={handedDrawn ? HIDDEN_FILL : FILL}>
    <Animated.View ref={root} onLayout={onRootLayout} pointerEvents={going ? 'box-none' : 'none'} style={[FILL, shownStyle]}>
      {!spec.pickNow && <Animated.View pointerEvents="none" style={[FILL, { backgroundColor: night ? POP_LIFT.scrim.night : POP_LIFT.scrim.day }, scrimStyle]} />}
      <Pressable accessibilityLabel="Put the row back" onPress={drop} style={FILL} />
      <Animated.View
        pointerEvents="none"
        // A sticker that peels off turns on its bottom left corner.
        style={[{ position: 'absolute', left, top, width: rect.width, height: rect.height, transformOrigin: 'left bottom' }, peelStyle]}
      >
       <Animated.View style={[FILL, stickerStyle]}>
        <Animated.View style={[FILL, corners, { backgroundColor: dropColour }, shadowStyle]} />
        {carryLook && <Animated.View pointerEvents="none" style={[FILL, corners, { backgroundColor: carryLook.drop }, shadowStyle, lookStyle]} />}
        {penned}
        {lookFace && (
          <Animated.View pointerEvents="none" style={[FILL, lookStyle]}>
            {lookFace}
          </Animated.View>
        )}
        {stamping && (
          <View pointerEvents="none" style={{ position: 'absolute', right: 14, top: 0, bottom: 0, justifyContent: 'center' }}>
            <DoneStamp
              delayMs={POP_LIFT.stampWaitMs}
              onHit={() => {
                haptics.pop();
                acts.find((a) => a.leave === 'stamp')?.onPress();
              }}
            />
          </View>
        )}
       </Animated.View>
      </Animated.View>
      {dust === 'pop' && (
        <View pointerEvents="none" style={{ position: 'absolute', left, top, width: rect.width, height: rect.height }}>
          <InkDust width={rect.width} height={rect.height} colour={ink} shape={POP_LIFT.dust} />
        </View>
      )}
      {dust === 'land' && (
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', left, top, width: rect.width, height: rect.height }, landPlace]}>
          <InkDust width={rect.width} height={rect.height} colour={ink} shape={POP_LIFT.dust} waitMs={Math.max(0, landAt.current - Date.now())} />
        </Animated.View>
      )}
      <View
        pointerEvents="box-none"
        onLayout={(e) => setBar(e.nativeEvent.layout)}
        style={{ position: 'absolute', left: 0, right: 0, top: barTop, flexDirection: 'row', justifyContent: 'center', gap: POP_LIFT.actGapPx }}
      >
        {acts.map((act, i) => {
          const box = boxes.current[i];
          return (
            <ActSticker
              key={act.key}
              act={act}
              at={i}
              fromX={bar && box ? cx - (bar.x + box.x + box.width / 2) : 0}
              fromY={bar && box ? cy - (bar.y + box.y + box.height / 2) : 0}
              ready={going && !!bar && laid >= acts.length}
              gone={gone}
              hover={hover}
              ink={ink}
              night={night}
              still={still}
              onBox={(next) => {
                if (!boxes.current[i]) setLaid((n) => n + 1);
                boxes.current[i] = next;
              }}
              onPress={() => pick(act)}
            />
          );
        })}
      </View>
      </Animated.View>
    </View>
  );
}

function useLandPlace(dy: SharedValue<number>, follow: SharedValue<number>, drawn: SharedValue<number>) {
  return useAnimatedStyle(() => ({ transform: [{ translateY: (drawn.value, dy.value + follow.value) }] }));
}

function ActSticker({
  act,
  at,
  fromX,
  fromY,
  ready,
  gone,
  hover,
  ink,
  night,
  still,
  onBox,
  onPress,
}: {
  act: LiftAct;
  at: number;
  fromX: number;
  fromY: number;
  ready: boolean;
  gone: SharedValue<number>;
  hover: SharedValue<number>;
  ink: string;
  night: boolean;
  still: boolean;
  onBox: (box: LayoutRectangle) => void;
  onPress: () => void;
}) {
  const t = useSharedValue(still ? 1 : 0);
  const fade = useSharedValue(still ? 1 : 0);
  // It flies once the line has been laid out, so it knows where the row is.
  React.useEffect(() => {
    if (!ready || still) return;
    const wait = POP_LIFT.actFirstMs + at * POP_LIFT.actStepMs;
    fade.value = withDelay(wait, withTiming(1, { duration: POP_LIFT.actFadeMs, easing: Easing.linear }));
    t.value = withDelay(wait, withSpring(1, ACT));
  }, [ready, still, at, fade, t]);
  // The finger over it presses it onto its shadow, the way every sticker sinks.
  const sink = useDerivedValue(() => (hover.value === at ? withSpring(1, SINK_DOWN) : withSpring(0, SINK_UP)), [at]);
  const tilt = TILTS[at % TILTS.length];
  const from = POP_LIFT.actFromScale;
  const style = useAnimatedStyle(() => {
    // Going back in, it runs the way it came, from where it had got to.
    const k = t.value * (1 - gone.value);
    return {
      opacity: fade.value * (1 - gone.value),
      transform: [
        { translateX: fromX * (1 - k) },
        { translateY: fromY * (1 - k) },
        { rotate: `${gone.value > 0 ? tilt * 0.5 : tilt * 3 + (tilt * 0.5 - tilt * 3) * t.value}deg` },
        { scale: from + (1 - from) * k },
      ],
    };
  }, [fromX, fromY, tilt]);
  const dropStyle = useAnimatedStyle(() => {
    const sh = Math.max(0, Math.min(POP_LIFT.actDropMax, t.value));
    return { transform: [{ translateX: ACT_DROP[0] * sh }, { translateY: ACT_DROP[1] * sh }] };
  });
  const faceStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: ACT_DROP[0] * sink.value }, { translateY: ACT_DROP[1] * sink.value }],
  }));
  return (
    <Animated.View style={style} onLayout={(e) => onBox(e.nativeEvent.layout)}>
      <PopMoveSticker kind={act.kind} label={act.label} icon={act.icon} ink={ink} night={night} size="act" onPress={onPress} dropStyle={dropStyle} faceStyle={faceStyle} />
    </Animated.View>
  );
}

const FILL = { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 } as const;
const HIDDEN_FILL = { ...FILL, opacity: 0 } as const;
/** A row keeps this much room under its sticker for the sticker's drop. */
const STICKER_ROOM = 5;
const ACT_SHAPE = { borderTopLeftRadius: 16, borderTopRightRadius: 19, borderBottomRightRadius: 15, borderBottomLeftRadius: 20 } as const;
