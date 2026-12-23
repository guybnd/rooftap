// HOUP-68: native port of apps/web/src/components/ui/swipe-actions.tsx
// (Hearth M3: right=complete/left=snooze). The web version hand-rolls pointer
// tracking because the browser gives no gesture primitive; on native,
// react-native-gesture-handler's `Gesture.Pan` + Reanimated own the tracking,
// threshold-crossing tick() haptic, and the clamp/spring-back.
import * as React from 'react';
import { Pressable, StyleSheet, Text, View, type ViewProps } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, runOnUI, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { G, Path } from 'react-native-svg';
import { GRAPHITE_HOLD, GRAPHITE_SWIPE, POP_GOOD_FILL, POP_HOLD, POP_LIFT, POP_PEEL_FOLD, POP_REMOVE_FILL, SWIPE_INTENT, popPeelFoldAt, springPhysics } from '@homeup/core';
import { cn } from '../lib/cn';
import { commit, select, tick } from '../lib/haptics';
import { popPressLetGo, popPressThud, usePopPress } from '../primitives/pop-press';
import { popHoldPopUp, popHoldShakeOn, popHoldUnwind, usePopHold } from '../primitives/pop-hold';
import { callPopLiftPlace, notePopRowArrived, nudgeRowsAround, openPopLift, setPopPeelCatch, PopNudgeView, type LiftAct, type LiftHandle } from './pop-lift';
import { holdPopRowLeave } from './pop-row-leave';
import { usePopBoxFill, usePopInk, usePopPage, usePopRowFrame } from '../theme/sketch';
import { PopRowFace } from './pop-row-face';
import { PeelLine, PeelTray, peelShown, type PeelCommand, type PeelState } from './peel-line';
import { useThemeMaterial } from '../theme/theme-provider';
import { openHoldTray, trayActsFrom } from './graphite-hold-tray';
import { useBottomSheetContext } from './bottom-sheet';
import { useSectionId } from './section-glow';
import { SwipeWell, wellIcon, type SwipeWellSide } from './swipe-well';
import { cornerStyle, useRowPlace } from './row-host';
import { CLIP_PAD_X, CLIP_PAD_Y, SwipeLaneProvider, TOUCH_HOLD, TOUCH_PAN, dropSlot, freeSlot, redrawSlot, resetSlot, slotOf, takeSlot, useSwipeLane, type SwipeLane, type SwipeSlotValues } from './swipe-lane';
import { kitFaceStyle } from '../lib/kit-face';
import { useTouchLayer } from '../primitives/touch-layer';
import { depsGate, ref, useFields, useOnce, useStableFns } from '../lib/row-kit';

const AnimatedPath = Animated.createAnimatedComponent(Path);

export interface SwipeConfig {
  /** Background tint class shown while dragging below the trigger threshold. */
  bg: string;
  /** Stronger background class once past the trigger threshold (action will fire). */
  activeBg: string;
  /** Icon revealed behind the row. */
  icon: React.ReactNode;
  /** Short action label shown beside the icon (e.g. "Got it", "Uncheck"). */
  label?: string;
}

export interface SwipeActionsProps extends ViewProps {
  children: React.ReactNode;
  onSwipeRight?: () => void;
  onSwipeLeft?: () => void;
  right?: SwipeConfig;
  left?: SwipeConfig;
  disabled?: boolean;
  /**
   * Fires after a sustained press-and-hold. Composed with the swipe `Pan` via
   * `Gesture.Race` so RNGH's own arbitration picks a winner — nesting a plain
   * RN `Pressable.onLongPress` inside this component's `GestureDetector`
   * (the pre-HOUP-198 approach on task/setup/grocery rows) doesn't reliably
   * fire: the Pan recognizer claims the native touch responder before the
   * Pressable's JS-timer-based long-press can complete, most visible on
   * release builds. Omit to disable long-press entirely.
   */
  onLongPress?: () => void;
  /** Hold duration before `onLongPress` fires (ms). Default 500. */
  longPressMs?: number;
  /** Fires when a hold begins (press-down, before pan-vs-hold is resolved) — drive a `holdProgress` fill from here. */
  onHoldStart?: () => void;
  /** Fires when the hold ends (release, cancel, or a resolved long-press). */
  onHoldEnd?: () => void;
  /**
   * Pop only: the commands the peel line shows for each side, in the order
   * they land. The first one is what `onSwipeRight`/`onSwipeLeft` already
   * does, so give it only to add a second: one sticker showing still means
   * armed, and the line stays open once the second lands. Left out, the row
   * peels and behaves exactly as it does now, in one move.
   */
  rightLine?: PeelCommand[];
  leftLine?: PeelCommand[];
  /**
   * Pop only: the row's moves, shown as stickers around the row once a hold
   * has lifted it (pop-lift.tsx). Given these, a hold lifts the row and does
   * not call `onLongPress`: give a "More" move that opens the menu.
   */
  liftActs?: LiftAct[];
  /** The row's id, so a row carried to another day is known when it shows up there. */
  liftId?: string;
}

/**
 * The one peel line that is open, anywhere. A line closes when another opens,
 * and a screen closes it with `closeOpenPeelLine` when its list is scrolled or
 * a tap lands somewhere else.
 */
let openLineNow: (() => void) | null = null;
export function closeOpenPeelLine(): void {
  const close = openLineNow;
  openLineNow = null;
  close?.();
}

const PF = POP_PEEL_FOLD;
// Taps on an open line closer than this are one tap.
const TAP_AGAIN_MS = 500;
const FOLD_BACK = springPhysics(PF.back);
const FOLD_PARK = springPhysics(PF.park);
const FOLD_OFF = springPhysics(PF.off);
/** Before the commands are laid out: where their far edges roughly are. */
const EDGES_GUESS = [72, 150];
/** A chosen Done that never left (the store said no): the sticker comes back after this long. */
const DONE_GIVE_UP_MS = POP_PEEL_FOLD.giveUpMs;
const MAX = 200; // px clamp
// Graphite's lit well (GRAPHITE_SWIPE): the row flies out on `fly`, or springs back on `back`.
const WELL_FLY = springPhysics(GRAPHITE_SWIPE.fly);
const WELL_BACK = springPhysics(GRAPHITE_SWIPE.back);
/** The fly's end, if its spring never says so (a lost UI-thread callback): the move runs anyway. */
const WELL_FLY_NET_MS = 600;
/** A move that keeps the row runs by now, if the back spring has not settled yet. */
const WELL_KEEP_MS = 350;
/** Moves that take the row off the list: a finish flies it out (the mock's Done and Tomorrow). */
const WELL_LEAVES: readonly string[] = ['done', 'tomorrow'];
const LONG_PRESS_SLOP_PX = 10; // matches Gesture.LongPress's own default maxDistance

// A Home row sticker's drop (3x4) needs room inside the clipping root, and
// so does the pixel the sticker springs back past its place by (Hearth 8.2).
const FRAME_ROOM = {
  paddingLeft: 1,
  paddingTop: 1,
  paddingRight: 3,
  paddingBottom: 4,
  marginLeft: -1,
  marginTop: -1,
  marginRight: -3,
  marginBottom: -4,
  borderRadius: 0,
} as const;
const FRAME_UNDERLAY = { left: 1, top: 1, right: 3, bottom: 4 } as const;

/**
 * A row's swipe. Its moving values come from the app's swipe lane (swipe-lane.tsx), borrowed only
 * while the row is touched or still moving: a row at rest builds none (HOUP-964). Outside any lane
 * (a test, a lone row) it makes a lane of one for itself.
 */
export function SwipeActions(props: SwipeActionsProps) {
  const lane = useSwipeLane();
  if (!lane) {
    return (
      <SwipeLaneProvider slots={1}>
        <SwipeActions {...props} />
      </SwipeLaneProvider>
    );
  }
  return <SwipeRow {...props} lane={lane} />;
}

let rowIds = 0;

/** A row's refs, made once per row (HOUP-1036: one hook for all of them, not one each). */
function makeRowRefs() {
  return {
    /** Who this row is to the lane's slots (never 0, which is a free slot). */
    me: ++rowIds,
    restGate: depsGate(),
    tickGate: depsGate(),
    wellGate: depsGate(),
    vRef: ref<SwipeSlotValues | null>(null),
    slotIdx: ref(-1),
    attachedGen: ref(-1),
    pendingFree: ref<{ i: number; gen: number } | null>(null),
    mounted: ref(true),
    crossedTrigger: ref(false),
    rootRef: ref<View | null>(null),
    closeLineRef: ref<() => void>(() => {}),
    carryRef: ref<(act: LiftAct) => boolean>(() => false),
    hitGuard: ref<ReturnType<typeof setTimeout> | null>(null),
    hitOnce: ref(false),
    stampHitRef: ref<(d: number, at: number) => void>(() => {}),
    // The move a choice will run, kept from the render that chose it: the stamp lands later, and a
    // recycled cell (FlashList) may hold another item's props by then (HOUP-1036 review).
    chosenFire: ref<((d: number, at: number) => void) | null>(null),
    flyCmd: ref<{ cmd: PeelCommand | undefined } | null>(null),
    giveUp: ref<ReturnType<typeof setTimeout> | null>(null),
    lastTapAt: ref(0),
    flyOnce: ref(false),
    flyNet: ref<ReturnType<typeof setTimeout> | null>(null),
    flyBack: ref<ReturnType<typeof setTimeout> | null>(null),
    flyDoneRef: ref<(d: number) => void>(() => {}),
    keepNet: ref<ReturnType<typeof setTimeout> | null>(null),
    keepSide: ref(0),
    attachRef: ref<(i: number, gen: number) => void>(() => {}),
    liftHandle: ref<LiftHandle | null>(null),
    heldAt: ref<{ x: number; y: number; width: number; height: number } | null>(null),
    ahead: ref<{ handle: LiftHandle | null; timer: ReturnType<typeof setTimeout> | null }>({ handle: null, timer: null }),
    lastEntryRef: ref<{ cfg: SwipeConfig; positive: boolean } | undefined>(undefined),
  };
}

function SwipeRow({
  children,
  onSwipeRight,
  onSwipeLeft,
  right,
  left,
  disabled,
  onLongPress,
  longPressMs = 500,
  onHoldStart,
  onHoldEnd,
  rightLine,
  leftLine,
  liftActs,
  liftId,
  className,
  lane,
  ...props
}: SwipeActionsProps & { lane: SwipeLane }) {
  const values = lane.values;
  // The row's touch machinery is held in a few hooks for the whole row (HOUP-1036, lib/row-kit.ts):
  // only the row under the finger uses it, and every row of every list builds it.
  const refs = useOnce(makeRowRefs);
  const fn = useStableFns();
  const me = refs.me;
  // The slot this row holds, -1 at rest. `vRef` is the same, at once: JS work that runs right after
  // the gesture took the slot (in the same batch as the attach) must see it before the redraw.
  // `tick` makes every let-go a new state, so a take and a let-go in one batch still run the free.
  const [ui, set] = useFields(() => ({
    view: { slot: -1, tick: 0 },
    rowW: 0,
    displayOffset: 0,
    wellOut: false,
    faceBox: { w: 0, h: 0 },
    peelSide: null as 'right' | 'left' | null,
    primed: false,
    openSide: null as 'right' | 'left' | null,
    lifted: false,
  }));
  const view = ui.view;
  const setView = set.view;
  const slot = view.slot;
  const vRef = refs.vRef;
  const slotIdx = refs.slotIdx;
  /** The touch the row's views are on the slot for. */
  const attachedGen = refs.attachedGen;
  /** A let-go whose views come off in the next commit: then the slot is freed. */
  const pendingFree = refs.pendingFree;
  const mounted = refs.mounted;
  const st = slot >= 0 ? lane.styles[slot] : undefined;
  const peel = slot >= 0 ? lane.peel[slot] : undefined;
  // The row's own sizes, handed to its slot on the UI thread as it takes one (the gesture's worklets
  // read them right away: a quick flick can end before the JS side has answered). Only a well row's
  // width is state: the well's fly and clamp are the only readers, and every other row skips a redraw.
  const rowW = ui.rowW;
  const setRowW = set.rowW;

  const displayOffset = ui.displayOffset;
  const setDisplayOffset = set.displayOffset;
  const crossedTrigger = refs.crossedTrigger;

  const syncDisplayOffset = fn('syncDisplayOffset', (value: number) => setDisplayOffset(value));
  const fireTick = fn('fireTick', () => tick());
  // Plain functions on purpose, as each render made them: a move chosen now runs with this render's
  // props even if it runs after a recycled cell is handed another item (HOUP-1036 review).
  const fireRight = () => (rightLine?.[0] ? rightLine[0].onPress() : onSwipeRight?.());
  const fireLeft = () => (leftLine?.[0] ? leftLine[0].onPress() : onSwipeLeft?.());
  const fireLongPress = fn('fireLongPress', () => onLongPress?.());
  const fireHoldStart = fn('fireHoldStart', () => onHoldStart?.());
  const fireHoldEnd = fn('fireHoldEnd', () => onHoldEnd?.());

  // In a Home row sticker the row spans the whole sticker and carries its pill.
  const frame = usePopRowFrame();
  // The sticker's press (Hearth 8.2): the row inside sinks it once the finger
  // rests. A pull takes it back up at once, with no bounce (Guy's rule: a
  // swipe never presses the sticker, it just comes away).
  const press = usePopPress();
  const { sink, pulled } = press;
  // Pop: holding a sticker shakes it, buzzes up and pops it free, in place
  // of the fill the other themes draw (Guy's pick "hold" A).
  const popRow = !!frame;
  const rootRef = refs.rootRef;
  // Graphite: the row slides over a lit well and flies out on a finish (swipe-well.tsx).
  const material = useThemeMaterial();
  const well = !popRow && material.kit.swipe === 'well';
  const trigger = well ? GRAPHITE_SWIPE.threshold : SWIPE_INTENT.armPx;
  /** The row is out of its place (pulled, flying or springing home): the root lets it show past its edge. */
  const wellOut = ui.wellOut;
  const setWellOut = set.wellOut;
  const flyRight = well && WELL_LEAVES.includes(rightLine?.[0]?.kind ?? '');
  const flyLeft = well && WELL_LEAVES.includes(leftLine?.[0]?.kind ?? '');
  const hasRight = !!onSwipeRight;
  const hasLeft = !!onSwipeLeft;
  // The commands each side shows under the peel. The first is what the row
  // already does on a swipe; a second one keeps the line open for a tap.
  const lineRight: PeelCommand[] = rightLine ?? (right && onSwipeRight ? [{ label: right.label ?? 'Done', onPress: onSwipeRight, kind: 'done' }] : []);
  const lineLeft: PeelCommand[] = leftLine ?? (left && onSwipeLeft ? [{ label: left.label ?? 'Later', onPress: onSwipeLeft, kind: 'more' }] : []);
  const peels = popRow && (lineRight.length > 0 || lineLeft.length > 0);
  // The row's place in the box that holds it (HOUP-774): every fill and the sliding face reach out to the
  // box's sides with the box's corners. A Home sticker (frame not flat) owns its place.
  // A peeling row keeps its own width: its fold, tray and commands are measured from its own edges.
  const place = useRowPlace(rootRef, !!frame && !frame.flat, !peels);
  // Which commands finish the row: chosen, Done is stamped on the place while the rest of the sticker
  // peels off. Only a line that says so; a row's plain swipe (directions, hide) closes and then acts.
  const stampRight = (rightLine ?? []).map((c) => c.kind === 'done');
  const stampLeft = (leftLine ?? []).map((c) => c.kind === 'done');
  const countRight = lineRight.length;
  const countLeft = lineLeft.length;

  // The same size as the face on the JS side: the lip's drawing box is sized in numbers. A "100%" box took the row's
  // own height from its top 6 dp up, so the strip was cut off flat above the row's foot (Guy, Dec 10).
  const faceBox = ui.faceBox;
  const setFaceBox = set.faceBox;
  /** Which side's tray is drawn, on the JS side: only while a row is pulled. */
  const peelSide = ui.peelSide;
  const setPeelSide = set.peelSide;
  /** The finger is down on a peeling row: its tray and lip are drawn ahead, so
   *  a pull shows them from its first frame, not after a busy JS thread
   *  answers which side it is. Cleared when the finger lifts with no pull. */
  const primed = ui.primed;
  const setPrimed = set.primed;
  /** Which side's line is open for a tap, if any. */
  const openSide = ui.openSide;
  const setOpenSide = set.openSide;
  const showSide = fn('showSide', (d: number) => {
    setPeelSide(d > 0 ? 'right' : d < 0 ? 'left' : null);
    if (d === 0) {
      setOpenSide(null);
      setPrimed(false);
    }
  });
  const closeLineRef = refs.closeLineRef;
  const closeLine = fn('closeLine', () => {
    if (openLineNow === closeLineRef.current) openLineNow = null;
    setPopPeelCatch(null, closeLineRef.current);
    setOpenSide(null);
    setDisplayOffset(0);
    const s = vRef.current;
    if (!s) return;
    s.parked.value = 0;
    if (s.fold.value > 0 && s.chosen.value < 0) {
      s.fold.value = withSpring(0, FOLD_BACK, (done) => {
        if (done) {
          s.side.value = 0;
          runOnJS(showSide)(0);
        }
      });
    }
    s.offset.value = withSpring(0, FOLD_BACK);
  });
  closeLineRef.current = closeLine;
  const openLine = fn('openLine', (d: number) => {
    // Only one line is open anywhere, so opening this one puts the last away.
    closeOpenPeelLine();
    openLineNow = closeLineRef.current;
    setOpenSide(d > 0 ? 'right' : 'left');
    // A touch anywhere else on the page puts the line away, and does nothing more.
    const close = closeLineRef.current;
    rootRef.current?.measureInWindow((x, y, width, height) => {
      if (openLineNow === close) setPopPeelCatch({ rect: { x, y, width, height }, close }, close);
    });
  });

  /** Lifts the row bare and runs a carrying move at once. False when there is no lift host. */
  const carryRef = refs.carryRef;
  const fireAt = (d: number, at: number) => {
      const line = d > 0 ? lineRight : lineLeft;
      const command = line[at];
      // A move the held row carries (Tomorrow): the row is lifted and carried there, as the mock's swipeDo does.
      const carried = command?.kind ? liftActs?.find((a) => a.kind === command.kind && a.leave === 'carry') : undefined;
      if (carried && carryRef.current(carried)) return;
      if (at === 0 && !command) (d > 0 ? onSwipeRight : onSwipeLeft)?.();
      else (command?.onPeel ?? command?.onPress)?.();
    };
  // A carry's place is asked for as soon as the move is chosen, not when the sticker is back down:
  // a screen that has to put its day line up (a whole redraw on a busy phone) does so while the
  // fold goes back, and the carry does not wait on it after (film 848e: 6.5 s from let-go to carry).
  const callCarryPlace = (d: number, at: number) => {
      const command = (d > 0 ? lineRight : lineLeft)[at];
      const carried = command?.kind ? liftActs?.find((a) => a.kind === command.kind && a.leave === 'carry') : undefined;
      if (carried) callPopLiftPlace(carried.carryTo, liftId);
    };
  // Chosen at the let-go: the line is drawn if it was not yet (a quick flick), and if its stamp
  // never hits (the line could not draw in time) the move is done anyway, so the row is never left gone.
  const hitGuard = refs.hitGuard;
  const hitOnce = refs.hitOnce;
  const chosenFire = refs.chosenFire;
  const flyCmd = refs.flyCmd;
  const stampHitRef = refs.stampHitRef;
  const noteChosen = fn('noteChosen', (d: number) => {
      hitOnce.current = false;
      chosenFire.current = fireAt;
      showSide(d);
      if (hitGuard.current) clearTimeout(hitGuard.current);
      hitGuard.current = setTimeout(() => {
        hitGuard.current = null;
        stampHitRef.current(d, 0);
      }, CHOSEN_HIT_GUARD_MS);
    });
  // Done: the stamp's hit. The count goes, the rows round it nudge, and the
  // place stays a beat with the stamp on it before it closes (the mock's swipeDo).
  const giveUp = refs.giveUp;
  const stampHit = fn('stampHit', (d: number, at: number) => {
      if (hitGuard.current) clearTimeout(hitGuard.current);
      hitGuard.current = null;
      // Once per choice: the guard and a late stamp must never finish it twice (a second finish undoes it).
      if (hitOnce.current) return;
      hitOnce.current = true;
      commit();
      if (liftId) holdPopRowLeave(liftId, PF.offRaceMs + PF.goneWaitMs);
      rootRef.current?.measureInWindow((x, y, width, height) => nudgeRowsAround({ x, y, width, height }, { px: -3, waitMs: 0 }, [{ px: 4, waitMs: 0 }]));
      (chosenFire.current ?? fireAt)(d, at);
      chosenFire.current = null;
      if (giveUp.current) clearTimeout(giveUp.current);
      // Still here long after: the finish did not take, so the sticker comes back down.
      giveUp.current = setTimeout(() => {
        hitOnce.current = false;
        const s = vRef.current;
        if (s) {
          s.chosen.value = -1;
          s.fold.value = withSpring(0, FOLD_BACK);
          s.side.value = 0;
        }
        setPeelSide(null);
        setOpenSide(null);
      }, DONE_GIVE_UP_MS);
    });
  stampHitRef.current = stampHit;

  /** A command on an open line, tapped. */
  const lastTapAt = refs.lastTapAt;
  const chooseTapped = fn('chooseTapped', (at: number) => {
      const s = vRef.current;
      if (!s) return;
      const d = s.side.value;
      if (!d || s.chosen.value >= 0) return;
      // A fast second tap lands before the line is drawn shut: one tap, one command (review).
      const now = Date.now();
      if (now - lastTapAt.current < TAP_AGAIN_MS) return;
      lastTapAt.current = now;
      hitOnce.current = false;
      s.parked.value = 0;
      if (openLineNow === closeLineRef.current) openLineNow = null;
      setPopPeelCatch(null, closeLineRef.current);
      setOpenSide(null);
      const stamps = d > 0 ? stampRight[at] : stampLeft[at];
      if (stamps) {
        chosenFire.current = fireAt;
        s.chosen.value = at;
        s.fold.value = withSpring(s.face.value.w + PF.offPastPx, FOLD_OFF);
        return;
      }
      // Every other command needs the whole sticker, so it goes back down first.
      callCarryPlace(d, at);
      s.fold.value = withSpring(0, FOLD_BACK, (done) => {
        // A new touch can cut the spring short: the command still runs (it was chosen).
        if (done) {
          s.side.value = 0;
          runOnJS(showSide)(0);
        }
        runOnJS(fireAt)(d, at);
      });
    });
  // Graphite: a finish flies the row out, then its move runs: the line's first command, as the
  // peel runs it (Done's onPeel marks it done with no second exit, the row is already gone).
  const flyOnce = refs.flyOnce;
  const flyNet = refs.flyNet;
  const flyBack = refs.flyBack;
  const clearFly = fn('clearFly', () => {
    if (flyNet.current) clearTimeout(flyNet.current);
    if (flyBack.current) clearTimeout(flyBack.current);
    flyNet.current = flyBack.current = null;
    const s = vRef.current;
    if (s) s.wellFlying.value = 0;
  });
  const flyDone = fn('flyDone', (d: number) => {
      if (flyNet.current) clearTimeout(flyNet.current);
      flyNet.current = null;
      const s = vRef.current;
      if (s) s.wellFlying.value = 0;
      if (flyOnce.current) return;
      flyOnce.current = true;
      if (s) s.wellGone.value = 1;
      commit();
      const kept = flyCmd.current;
      flyCmd.current = null;
      const command = kept ? kept.cmd : (d > 0 ? rightLine : leftLine)?.[0];
      (command?.onPeel ?? command?.onPress)?.();
      // Still here long after: the move did not take, so the row comes back.
      flyBack.current = setTimeout(() => {
        flyBack.current = null;
        flyOnce.current = false;
        setDisplayOffset(0);
        const b = vRef.current;
        if (!b) return;
        b.wellGone.value = 0;
        b.wellBusy.value = 0;
        b.offset.value = withSpring(0, WELL_BACK, (done) => {
          if (done) {
            b.wellOutUI.value = 0;
            runOnJS(setWellOut)(false);
          }
        });
      }, DONE_GIVE_UP_MS);
    });
  const flyDoneRef = refs.flyDoneRef;
  flyDoneRef.current = flyDone;
  const flyStart = fn('flyStart', (d: number) => {
      if (flyNet.current) clearTimeout(flyNet.current);
      flyCmd.current = { cmd: (d > 0 ? rightLine : leftLine)?.[0] };
      flyNet.current = setTimeout(() => flyDone(d), WELL_FLY_NET_MS);
    });
  // A move that keeps the row runs once it is back, or after `WELL_KEEP_MS` (the row is nearly home by then).
  const keepNet = refs.keepNet;
  const keepSide = refs.keepSide;
  const keepDone = (d: number) => {
      if (!keepNet.current) return;
      clearTimeout(keepNet.current);
      keepNet.current = null;
      (d > 0 ? fireRight : fireLeft)();
    };
  const keepStart = (d: number) => {
      // A move still waiting (a second swipe inside the wait) runs now: it is never dropped.
      if (keepNet.current) {
        const was = keepNet.current;
        clearTimeout(was);
        keepNet.current = null;
        (keepSide.current > 0 ? fireRight : fireLeft)();
      }
      keepSide.current = d;
      keepNet.current = setTimeout(() => keepDone(d), WELL_KEEP_MS);
    };

  // Taking and letting go of a slot (swipe-lane.tsx).
  const attachRef = refs.attachRef;
  const attach = fn('attach', (i: number, gen: number) => attachRef.current(i, gen));
  const letGo = (i: number, gen: number) => {
    if (slotIdx.current !== i || attachedGen.current !== gen) {
      // Its views are not on the slot for this touch (none, or a newer touch's attach is on its way): free
      // it now if it is still this touch's; a newer touch frees it on its own rest.
      if (slotIdx.current < 0) freeSlot(lane, i, me, gen);
      return;
    }
    // At rest with the finger off: the row's views let the slot's styles go, then it is freed.
    vRef.current = null;
    slotIdx.current = -1;
    lane.owners[i] = null;
    pendingFree.current = { i, gen };
    setView((v) => ({ slot: -1, tick: v.tick + 1 }));
  };
  attachRef.current = (i: number, gen: number) => {
    // A row that went away before its attach came: the slot goes back.
    if (!mounted.current) return dropSlot(lane, i, me);
    const s = values[i];
    pendingFree.current = null;
    vRef.current = s;
    slotIdx.current = i;
    attachedGen.current = gen;
    lane.owners[i] = { me, flown: (d) => flyDoneRef.current(d), rested: (g) => letGo(i, g) };
    setView((v) => (v.slot === i ? v : { slot: i, tick: v.tick + 1 }));
  };
  React.useEffect(() => {
    if (view.slot >= 0) {
      // Put on its views: work its styles out again once they are on the screen.
      redrawSlot(values[view.slot], 'all');
      return;
    }
    const p = pendingFree.current;
    if (!p) return;
    pendingFree.current = null;
    freeSlot(lane, p.i, me, p.gen);
  }, [view, lane, values, me, pendingFree]);
  // A row that goes away while it holds a slot puts it back, and nothing it left running (a lift's
  // close, a timer) can move the slot once another row has it. One effect for all the row's
  // going-away work (HOUP-1036), in the order the separate effects ran.
  React.useEffect(() => {
    mounted.current = true;
    return () => {
      // A line that is open is put away when the list under it moves.
      if (openLineNow === closeLineRef.current) openLineNow = null;
      setPopPeelCatch(null, closeLineRef.current);
      if (hitGuard.current) clearTimeout(hitGuard.current);
      if (giveUp.current) clearTimeout(giveUp.current);
      if (keepNet.current) clearTimeout(keepNet.current);
      mounted.current = false;
      const i = slotIdx.current >= 0 ? slotIdx.current : pendingFree.current?.i ?? -1;
      vRef.current = null;
      slotIdx.current = -1;
      pendingFree.current = null;
      if (i >= 0) dropSlot(lane, i, me);
      clearFly();
      dropAhead();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lane, me]);

  // A list that hands this row to another item (a recycled cell) gets it back in its place.
  // A stamped Pop row too: a recycled cell is never unmounted, and its slot would stay out (HOUP-964).
  React.useEffect(() => {
    clearFly();
    flyOnce.current = false;
    hitOnce.current = false;
    flyCmd.current = null;
    chosenFire.current = null;
    if (hitGuard.current) clearTimeout(hitGuard.current);
    if (giveUp.current) clearTimeout(giveUp.current);
    hitGuard.current = giveUp.current = null;
    setWellOut(false);
    setDisplayOffset(0);
    setPeelSide(null);
    setOpenSide(null);
    setPrimed(false);
    const s = vRef.current;
    if (!s) return;
    runOnUI(() => {
      'worklet';
      resetSlot(s);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liftId, well]);

  const hold = usePopHold(() => vRef.current);
  const holdStill = hold.still;
  const holdBegin = fn('holdBegin', () => hold.begin());
  const holdPopNow = fn('holdPopNow', () => hold.pop());
  const holdEnd = fn('holdEnd', () => hold.end());
  // The row's kind, told to the slot as the row takes it.
  const peelsN = peels ? 1 : 0;
  const wellN = well ? 1 : 0;
  /** The finger landed (`bit` says which gesture): the row takes a slot on the UI thread, and its views its styles. */
  const taker = { me, peels: peelsN, well: wellN, rowW, faceW: faceBox.w, faceH: faceBox.h };
  const take = (bit: number): number => {
    'worklet';
    const i = takeSlot(values, taker, bit);
    if (i >= 0) runOnJS(attach)(i, values[i].gen.value);
    return i;
  };
  const pan = Gesture.Pan()
    .enabled(!disabled)
    // Clearly sideways, or it is the list's scroll (core swipe-intent.ts, HOUP-1163).
    .activeOffsetX([-SWIPE_INTENT.startPx, SWIPE_INTENT.startPx])
    .failOffsetY([-SWIPE_INTENT.driftPx, SWIPE_INTENT.driftPx])
    .onBegin(() => {
      'worklet';
      // The finger landed: the row takes a slot on this thread at once, and its views take the slot's styles.
      const i = take(TOUCH_PAN);
      if (i < 0) return;
      const s = values[i];
      if (!peels) return;
      // A close that was cut short (two closes racing after a tap on Mine) can leave the side set
      // and the fold a pixel or two out: invisible until a press sinks the row and shows the tray's
      // edge above it (films 848e and 848f, a plain tap). Nothing open and nothing chosen: it is shut.
      if (!s.parked.value && s.chosen.value < 0 && s.fold.value < 3 && s.side.value !== 0) {
        s.fold.value = 0;
        s.side.value = 0;
        runOnJS(showSide)(0);
      }
      runOnJS(setPrimed)(true);
    })
    .onFinalize(() => {
      'worklet';
      const i = slotOf(values, me);
      if (i < 0) return;
      const s = values[i];
      s.touch.value = s.touch.value & ~TOUCH_PAN;
      if (!peels) return;
      // No pull and no open line: a side left over from a close that was cut short goes too.
      if (s.side.value !== 0 && s.chosen.value < 0 && !s.parked.value && s.fold.value < 0.5) {
        s.side.value = 0;
        runOnJS(showSide)(0);
      }
      if (s.side.value === 0) runOnJS(setPrimed)(false);
    })
    .onStart(() => {
      'worklet';
      popPressLetGo(sink, pulled);
      runOnJS(holdEnd)();
      // Taken at the finger's landing; taken here if that never came.
      const had = slotOf(values, me);
      const i = had >= 0 ? had : take(TOUCH_PAN);
      if (i < 0) return;
      const s = values[i];
      // A row that flew out and whose move ran takes no new pull while the list lets go of it.
      if (well && (s.wellGone.value || s.wellBusy.value)) return;
      s.armed.value = 0;
      if (peels && s.chosen.value < 0) {
        // A pull on a row whose line is open goes on from where its fold is.
        if (openLineNow) runOnJS(closeOpenPeelLine)();
        return;
      }
      runOnJS(closeLine)();
    })
    .onUpdate((event) => {
      'worklet';
      const i = slotOf(values, me);
      if (i < 0) return;
      const s = values[i];
      const { fold, side, shown, armed, edges, offset, rowW, wellOutUI } = s;
      if (peels) {
        if (s.chosen.value >= 0) return;
        s.parked.value = 0;
        const x = event.translationX;
        const d = x > 0 ? (countRight > 0 ? 1 : 0) : x < 0 ? (countLeft > 0 ? -1 : 0) : 0;
        if (d !== side.value) {
          // Pulled across to the other side: that side starts from nothing.
          side.value = d;
          shown.value = 0;
          armed.value = 0;
          edges.value = [];
          fold.value = 0;
          runOnJS(showSide)(d);
          if (!d) return;
        }
        if (!d) return;
        const known = edges.value.length > 0 ? edges.value : EDGES_GUESS.slice(0, d > 0 ? countRight : countLeft);
        const fs = known.map((e) => e + PF.landPx);
        const line = Math.max(...known) + PF.linePx;
        const f = popPeelFoldAt(Math.abs(x), fs, line);
        fold.value = f;
        const was = shown.value;
        const mask = peelShown(f, known, was);
        if (mask !== was) {
          shown.value = mask;
          // A soft click as the second command lands. The first only shows what is coming: its click is the arming one.
          if (mask > was && mask !== 1) runOnJS(select)();
        }
        // The first command arms further on than it lands (HOUP-1163): a firmer click says a let-go now
        // does it, and a soft one that it no longer does.
        const arm = Math.abs(x) >= PF.armPx ? 1 : 0;
        if (arm !== armed.value) {
          armed.value = arm;
          if (mask === 1) runOnJS(arm ? tick : select)();
        }
        return;
      }
      if (well && (s.wellGone.value || s.wellBusy.value)) return;
      const next = event.translationX > 0 ? (hasRight ? event.translationX : 0) : hasLeft ? event.translationX : 0;
      // The well's row follows the finger the whole way (the mock has no stop).
      const lim = well ? Math.max(MAX, rowW.value) : MAX;
      const clamped = Math.max(-lim, Math.min(lim, next));
      if (well && clamped !== 0 && !wellOutUI.value) {
        wellOutUI.value = 1;
        runOnJS(setWellOut)(true);
      }
      offset.value = clamped;
      runOnJS(syncDisplayOffset)(clamped);
    })
    .onEnd((event, success) => {
      'worklet';
      const i = slotOf(values, me);
      if (i < 0) return;
      const s = values[i];
      const { fold, side, shown, armed, edges, chosen, parked, face, offset, rowW, wellGone, wellBusy, wellFlying, wellOutUI } = s;
      if (peels) {
        const d = side.value;
        if (!d || chosen.value >= 0) return;
        const f = fold.value;
        const mask = shown.value;
        let n = 0;
        for (let i = 0; i < 4; i++) n += (mask >> i) & 1;
        // Moving at vd px a second the way it was pulled.
        const vd = event.velocityX * d;
        // One command showing, and armed: let go and it is done. A touch the system took away (its back
        // move, the notification shade) is not a let-go: nothing is chosen.
        if (success && n < 2 && armed.value) {
          const stamps = d > 0 ? stampRight[0] : stampLeft[0];
          if (stamps) {
            chosen.value = 0;
            // A quick flick can end before the JS side drew the line: draw it now, so Done is stamped.
            runOnJS(noteChosen)(d);
            const far = face.value.w + PF.offPastPx;
            fold.value = withSpring(far, { ...FOLD_OFF, velocity: Math.min(Math.max(vd, 0), 9 * (far - f)) });
            return;
          }
          runOnJS(callCarryPlace)(d, 0);
          fold.value = withSpring(0, { ...FOLD_BACK, velocity: 0 }, (done) => {
            // A new touch can cut the spring short: the command still runs (it was chosen).
            if (done) {
              side.value = 0;
              runOnJS(showSide)(0);
            }
            runOnJS(fireAt)(d, 0);
          });
          return;
        }
        // Two showing: the line stays open, for a tap.
        if (success && n >= 2) {
          const known = edges.value.length > 0 ? edges.value : EDGES_GUESS;
          const line = Math.max(...known) + PF.linePx;
          const span = Math.max(1, Math.abs(line - f));
          fold.value = withSpring(line, { ...FOLD_PARK, velocity: Math.min(Math.max(vd, -8 * span), 8 * span) });
          parked.value = 1;
          runOnJS(openLine)(d);
          return;
        }
        // Nothing chosen: the sticker goes back down onto its place.
        const v = f > 1 ? Math.min(Math.max(-vd, -8 * f), 8 * f) : 0;
        fold.value = withSpring(0, { ...FOLD_BACK, velocity: v }, (done) => {
          if (!done) return;
          side.value = 0;
          // The mock's swipeClose: the thud comes once the sticker is back down on its place.
          if (f > PF.thudPastPx) popPressThud(sink, PF.thud);
          runOnJS(showSide)(0);
        });
        return;
      }
      const o = offset.value;
      if (well) {
        if (wellGone.value || wellBusy.value) return;
        const v = event.velocityX;
        const d = o > 0 ? 1 : -1;
        // Only a let-go past the line runs the move: a flick short of it does not, and neither does a
        // touch the system took away (HOUP-1163).
        const go = success && Math.abs(o) >= GRAPHITE_SWIPE.threshold;
        if (go && (d > 0 ? flyRight : flyLeft)) {
          // Out past the edge at the finger's speed (the mock's |v| / W on a 0..1 spring), then the move.
          const w = Math.max(1, rowW.value);
          const to = d * (w + GRAPHITE_SWIPE.flyPastPx);
          runOnJS(flyStart)(d);
          wellFlying.value = d;
          wellBusy.value = 1;
          offset.value = withSpring(to, { ...WELL_FLY, velocity: ((d * Math.abs(v)) / w) * Math.abs(to - o) }, (done) => {
            if (done && wellFlying.value) {
              wellFlying.value = 0;
              runOnJS(flyDone)(d);
            }
          });
          return;
        }
        // A move that keeps the row (directions, undo): the row springs back, then it runs. Run at
        // the let-go, a move that leaves the app (Maps) stopped the spring with the row still out (HOUP-772).
        if (go) runOnJS(keepStart)(d);
        offset.value = withSpring(0, WELL_BACK, (done) => {
          if (go && done) runOnJS(keepDone)(d);
          if (done) {
            wellOutUI.value = 0;
            runOnJS(setWellOut)(false);
          }
        });
        runOnJS(syncDisplayOffset)(0);
        return;
      }
      if (success && o >= SWIPE_INTENT.armPx) runOnJS(fireRight)();
      else if (success && o <= -SWIPE_INTENT.armPx) runOnJS(fireLeft)();
      offset.value = withTiming(0, { duration: 200 });
      runOnJS(syncDisplayOffset)(0);
    });

  // Raced (not composed simultaneously) against `pan`: whichever resolves
  // first wins and cancels the other, so a stationary hold arms the fill
  // while any real horizontal drag hands off to the swipe as before.
  const longPress = Gesture.LongPress()
    .enabled(!disabled && !!onLongPress)
    .minDuration(popRow ? POP_HOLD.ms : longPressMs)
    .maxDistance(LONG_PRESS_SLOP_PX)
    .onBegin(() => {
      'worklet';
      if (popRow) {
        const i = take(TOUCH_HOLD);
        if (i >= 0 && !holdStill) popHoldShakeOn(values[i].clock, values[i].shake);
        runOnJS(holdBegin)();
      } else runOnJS(fireHoldStart)();
    })
    .onStart(() => {
      'worklet';
      if (popRow) {
        const i = slotOf(values, me);
        if (i >= 0) {
          const s = values[i];
          if (holdStill) s.lift.value = 1;
          else popHoldPopUp(s.clock, s.shake, s.lift);
        }
        runOnJS(holdPopNow)();
      }
      runOnJS(fireLongPress)();
    })
    .onFinalize(() => {
      'worklet';
      const i = slotOf(values, me);
      if (i >= 0) values[i].touch.value = values[i].touch.value & ~TOUCH_HOLD;
      if (popRow) runOnJS(holdEnd)();
      else runOnJS(fireHoldEnd)();
    });

  // Pop, with moves to show: the hold lifts the row (pop-lift.tsx). The hold
  // is a pan that only starts once the finger has rested, so the same finger
  // can slide onto one of the stickers and let go there.
  const lifts = popRow && !!liftActs && liftActs.length > 0;
  const lifted = ui.lifted;
  const setLifted = set.lifted;
  // Before the row is painted: the copy's room closes in the same frame the row shows, not a few
  // frames after (film 848h: the row and its carried copy showed one under the other for 0.1 s).
  React.useLayoutEffect(() => notePopRowArrived(liftId), [liftId]);
  const liftHandle = refs.liftHandle;
  // Where the row is, measured as the finger lands: the pop must not wait for a measure.
  const heldAt = refs.heldAt;
  // The lift drawn ahead while the hold still shakes, so the pop does not wait for its first draw.
  const ahead = refs.ahead;
  const openLift = fn('openLift', (x: number, y: number, width: number, height: number, waitFor?: SwipeSlotValues['liftGo'], pickNow?: LiftAct) => {
      const sits = frame && !frame.flat;
      // The root keeps room for the sticker's drop (FRAME_ROOM): the sticker itself is inside it.
      const rect = sits ? { x: x + 1, y: y + 1, width: width - 4, height: height - 5 } : { x, y, width, height };
      return openPopLift({
        id: liftId,
        rect,
        frame,
        pressed: sink.value,
        node: children,
        acts: pickNow ? [] : liftActs ?? [],
        waitFor,
        pickNow,
        onClosed: (gone) => {
          liftHandle.current = null;
          // The copy has settled where the row rests: the row, hidden under it all along, is put
          // at rest before it shows again. Letting it spring down from its pop here made it
          // judder back into place after the copy had already landed.
          hold.rest();
          // A row that has left stays out of sight while the list lets go of it.
          if (gone) setTimeout(() => setLifted(false), 600);
          else setLifted(false);
        },
      });
    });
  carryRef.current = (act: LiftAct) => {
    const node = rootRef.current;
    if (!node) return false;
    callPopLiftPlace(act.carryTo, liftId);
    node.measureInWindow((x, y, width, height) => {
      const opened = openLift(x, y, width, height, undefined, act);
      if (!opened) return act.onPress();
      liftHandle.current = opened;
      setLifted(true);
    });
    return true;
  };
  const dropAhead = fn('dropAhead', () => {
    const a = ahead.current;
    if (a.timer) clearTimeout(a.timer);
    a.timer = null;
    a.handle?.cancel();
    a.handle = null;
  });
  const liftBegin = fn('liftBegin', () => {
    hold.begin();
    heldAt.current = null;
    dropAhead();
    rootRef.current?.measureInWindow((x, y, width, height) => (heldAt.current = { x, y, width, height }));
    ahead.current.timer = setTimeout(() => {
      ahead.current.timer = null;
      const at = heldAt.current;
      if (!at || liftHandle.current) return;
      // Turns 1 on the UI thread's frame of the pop: a lift drawn ahead shows then.
      ahead.current.handle = openLift(at.x, at.y, at.width, at.height, vRef.current?.liftGo);
    }, POP_LIFT.aheadMs);
  });
  const liftNow = fn('liftNow', () => {
    hold.pop();
    const a = ahead.current;
    if (a.timer) clearTimeout(a.timer);
    a.timer = null;
    if (a.handle) {
      // Drawn ahead: it went on the UI thread at the pop already.
      liftHandle.current = a.handle;
      a.handle = null;
      setLifted(true);
      return;
    }
    const open = (x: number, y: number, width: number, height: number) => {
      const opened = openLift(x, y, width, height);
      if (!opened) {
        // No host in this window: the menu opens, as it did.
        onLongPress?.();
        return;
      }
      liftHandle.current = opened;
      setLifted(true);
    };
    const at = heldAt.current;
    if (at) open(at.x, at.y, at.width, at.height);
    else rootRef.current?.measureInWindow(open);
  });
  const liftCancel = fn('liftCancel', () => {
    dropAhead();
    hold.end();
  });
  const liftHover = fn('liftHover', (x: number, y: number) => liftHandle.current?.hover(x, y));
  const liftRelease = fn('liftRelease', () => {
    if (liftHandle.current) liftHandle.current.release();
    else hold.end();
  });
  const liftPan = Gesture.Pan()
    .enabled(!disabled && lifts)
    .activateAfterLongPress(POP_HOLD.ms)
    .onBegin(() => {
      'worklet';
      const i = take(TOUCH_HOLD);
      if (i >= 0) {
        const s = values[i];
        s.liftGo.value = 0;
        if (!holdStill) popHoldShakeOn(s.clock, s.shake);
      }
      runOnJS(liftBegin)();
    })
    .onStart(() => {
      'worklet';
      const i = slotOf(values, me);
      if (i >= 0) {
        const s = values[i];
        s.liftGo.value = 1;
        if (holdStill) s.lift.value = 1;
        else popHoldPopUp(s.clock, s.shake, s.lift);
      }
      runOnJS(liftNow)();
    })
    .onUpdate((event) => {
      'worklet';
      if (Math.abs(event.translationX) + Math.abs(event.translationY) > LONG_PRESS_SLOP_PX) runOnJS(liftHover)(event.absoluteX, event.absoluteY);
    })
    .onFinalize((_event, success) => {
      'worklet';
      const i = slotOf(values, me);
      if (i >= 0) values[i].touch.value = values[i].touch.value & ~TOUCH_HOLD;
      if (success) runOnJS(liftRelease)();
      else {
        if (i >= 0) popHoldUnwind(values[i].clock, values[i].shake, values[i].lift);
        runOnJS(liftCancel)();
      }
    });

  // Graphite, with moves to show: the hold lifts the row into the tray (graphite-hold-tray.tsx).
  const kitHold = material.kit.hold;
  // The tray's host is drawn in the app's window: a row inside a sheet (its own window) keeps its long press.
  const inSheet = !!useBottomSheetContext();
  const section = useSectionId();
  const trays = !popRow && !inSheet && kitHold === 'tray' && !!liftActs && liftActs.length > 0;
  const openTray = fn('openTray', () => {
    const acts = trayActsFrom(liftActs ?? [], [...(leftLine ?? []), ...(rightLine ?? [])]);
    const node = rootRef.current;
    if (!node) return onLongPress?.();
    node.measureInWindow((x, y, width, height) => {
      // Not on the screen yet: nothing to lift, the sheet opens.
      if (width <= 0 || height <= 0) return onLongPress?.();
      const opened = openHoldTray({ rect: { x, y, width, height }, node: children, acts, sectionId: section ?? 'household', onClosed: () => setLifted(false) });
      // No host in this window: the sheet opens, as it did.
      if (!opened) return onLongPress?.();
      setLifted(true);
    });
  });
  const trayPress = Gesture.LongPress()
    .enabled(!disabled && trays)
    .minDuration(GRAPHITE_HOLD.holdMs)
    .maxDistance(LONG_PRESS_SLOP_PX)
    // No arming fill: the picked hold shows nothing until the row lifts (mock holdA).
    .onStart(() => {
      'worklet';
      runOnJS(openTray)();
    });

  const composedGesture = lifts ? Gesture.Race(pan, liftPan) : trays ? Gesture.Race(pan, trayPress) : onLongPress ? Gesture.Race(pan, longPress) : pan;

  // The slot's styles (swipe-lane.tsx) are put on the row's views only while it holds one. They read
  // the slot's drawn ticks, worked out again once each view is on the screen (redraw-on-screen.ts):
  // the lip as the pull starts, the tray as it mounts, and every redraw of the row while it peels (a
  // redraw from the store, Mine's avatar coming in, put the fold's clip and face back to an old answer,
  // 848u-848w logs). A plain row: once it is back at rest, and when its place changes (a Graphite Home
  // row stuck open, HOUP-774).
  const redraw = fn('redraw', (which: 'tray' | 'lip' | 'well' | 'all') => {
    const s = vRef.current;
    if (s) redrawSlot(s, which);
  });
  const trayOnScreen = fn('trayOnScreen', () => redraw('tray'));
  const lipOnScreen = fn('lipOnScreen', () => redraw('lip'));
  const atRest = displayOffset === 0;

  const abs = Math.abs(displayOffset);
  const active = abs >= trigger;
  const cfg = displayOffset > 0 ? right : displayOffset < 0 ? left : undefined;

  // Underlay content (icon/label/direction) is fine to lag slightly on JS
  // state, but the underlay must *disappear* the instant offset.value
  // returns to 0 on the UI thread — retain the last-shown cfg/direction so
  // the opacity-driven unmount below never races an empty render.
  const lastEntryRef = refs.lastEntryRef;
  if (cfg) lastEntryRef.current = { cfg, positive: displayOffset > 0 };
  const entry = lastEntryRef.current;

  const wellShown = well && !!entry && !!st;
  const wellSideNow = entry?.positive;
  // In a box that holds rows (RowHost), the row's place is the box's whole width: every fill and the
  // sliding face reach out to the box's sides and wear its corners (a clipping card's own corners cut them).
  const inPlace = place.reach != null;
  // The root takes the place's whole width and corners and clips to them: the fills fill it, and a row that
  // slides is cut at its place's edges, never past its card (HOUP-774).
  const placeRoot =
    place.reach && place.corners && peels
      ? // A peeling row keeps its own width, but its box wears the place's corners (a coloured Tasks row
        // is square where its slice is): never the root's own round corners.
        cornerStyle(place.corners)
      : place.reach && place.corners
      ? {
          marginLeft: -place.reach.left,
          marginRight: -place.reach.right,
          paddingLeft: place.reach.left,
          paddingRight: place.reach.right,
          overflow: 'hidden' as const,
          ...cornerStyle(place.corners),
        }
      : null;
  const placeStyle = place.corners && inPlace ? { overflow: 'hidden' as const, ...cornerStyle(place.corners) } : null;
  // The sliding row's own ground, as wide as its place (it sits inside the root's side room).
  const faceReach = place.reach && placeStyle && !peels ? { ...placeStyle, left: -place.reach.left, right: -place.reach.right } : null;
  // One effect for the row's redraws and its arming click (HOUP-1036): each piece runs when its own
  // deps change, as its own effect did, in the same order.
  React.useEffect(() => {
    // A peeling row: on every redraw while it holds a slot.
    if (peels && vRef.current) {
      redraw('tray');
      redraw('lip');
    }
    // A plain row: once it is back at rest (not on every drag frame's redraw), and when its place changes.
    if (refs.restGate([peels, atRest, place.reach, place.corners]) && !peels && atRest) redraw('tray');
    if (refs.tickGate([displayOffset, trigger])) {
      const past = Math.abs(displayOffset) >= trigger;
      // Arming clicks firm; pulling back under the line clicks softer (disarmed).
      if (past && !crossedTrigger.current) fireTick();
      else if (!past && crossedTrigger.current && displayOffset !== 0) select();
      crossedTrigger.current = past;
    }
    // The well's styles are worked out again when it mounts or turns to the other side, not on every drag frame.
    if (refs.wellGate([wellShown, wellSideNow]) && wellShown) redraw('well');
  });
  const wellSide = (positive: boolean, c: SwipeConfig): SwipeWellSide => {
    const command = (positive ? rightLine : leftLine)?.[0];
    const draw = command?.icon;
    return { icon: (col) => wellIcon(draw ? draw(col) : c.icon, col), label: command?.label ?? c.label };
  };

  // Pop: the sliding row covers the underlay with its box's own fill (the
  // row is otherwise see-through and the action showed under its icon), and
  // the underlay is an outlined sticker block.
  const boxFill = usePopBoxFill();
  const popInk = usePopInk();
  const { look } = usePopPage();
  const iconTone = entry && React.isValidElement(entry.cfg.icon)
    ? (entry.cfg.icon.props as { className?: string }).className
    : undefined;

  // A Pop row is nudged when a sticker next to it pops or lands (PopNudgeView); other rows draw a plain view.
  const Root = popRow ? PopNudgeView : Animated.View;
  return (
    <Root
      ref={rootRef}
      collapsable={false}
      className={cn('relative overflow-hidden rounded-2xl', className)}
      {...props}
      // A lifted row is drawn above the app by the lift host: its place stays, empty.
      style={[frame && !frame.flat ? FRAME_ROOM : null, props.style, well && wellOut ? WELL_SLIDING : null, frame && !frame.flat && (peelSide !== null || primed) ? PEELING_ROOT : null, placeRoot, lifted ? { opacity: 0 } : null]}
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width - (place.reach && !peels ? place.reach.left + place.reach.right : 0);
        if (well) setRowW(w);
        if (vRef.current) vRef.current.rowW.value = w;
        place.measure();
        props.onLayout?.(e);
      }}
    >
      {/* Always under a peeling row (one view and one drawn pattern), so a pull shows it from its
          first frame; hidden until the row is pulled. */}
      {peels && st && peel && (
        <Animated.View pointerEvents="none" style={[FILL_ABS, frame && !frame.flat ? FRAME_UNDERLAY : null, placeStyle, st.tray]} onLayout={trayOnScreen}>
          <PeelTray
            state={peel}
            ink={popInk}
            look={look}
            corners={place.corners ? cornerStyle(place.corners) : undefined}
          />
        </Animated.View>
      )}
      {well && entry && st && slot >= 0 && (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, placeStyle, st.wellShown]}>
          <SwipeWell
            square={inPlace}
            offset={values[slot].offset}
            armed={values[slot].wellArmed}
            hop={values[slot].wellHop}
            labelOn={values[slot].wellLabel}
            drawn={values[slot].wellDrawn}
            side={entry.positive ? 1 : -1}
            active={active}
            what={wellSide(entry.positive, entry.cfg)}
          />
        </Animated.View>
      )}
      {!peels && !well && entry && st && (
        <TouchLayerMark name="swipe-underlay" />
      )}
      {!peels && !well && entry && st && (
        <Animated.View
          style={[
            st.underlay,
            frame && !frame.flat ? FRAME_UNDERLAY : null,
            boxFill
              ? {
                  borderWidth: 2,
                  borderColor: popInk,
                  borderRadius: 16,
                  // Pop: a bright sticker block, mint to finish, pink to remove.
                  backgroundColor: entry.positive ? POP_GOOD_FILL : POP_REMOVE_FILL,
                  opacity: active ? 1 : 0.85,
                }
              : null,
            // In its place the block fills the row's whole place: the box around it draws the outline.
            placeStyle,
            placeStyle && boxFill ? NO_OUTLINE : null,
          ]}
          className={cn(
            'absolute inset-0 flex-row items-center rounded-2xl',
            active ? entry.cfg.activeBg : entry.cfg.bg,
            entry.positive ? 'justify-start pl-4' : 'justify-end pr-4'
          )}
          accessible={!!entry.cfg.label}
          accessibilityLabel={entry.cfg.label}
        >
          <View
            className="flex-row items-center gap-2"
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
          >
            {entry.cfg.icon}
            {entry.cfg.label && (
              <Text
                numberOfLines={1}
                className={cn(
                  'text-sm font-semibold tracking-tight',
                  active ? 'text-white' : iconTone,
                  active ? 'opacity-100' : 'opacity-70'
                )}
                style={boxFill ? { color: popInk, opacity: 1, fontWeight: '800', paddingRight: 2 } : undefined}
              >
                {entry.cfg.label}
              </Text>
            )}
          </View>
        </Animated.View>
      )}
      <GestureDetector gesture={composedGesture}>
        {frame ? (
          // A Home row sticker: the sliding layer carries the sticker itself
          // (outline, fill, corners, drop, pill), so the whole sticker slides
          // off a mint block of the same size.
          <Animated.View style={[CARD_OVER_TRAY, st?.card]}>
            {peels ? (
              <>
                <Animated.View pointerEvents="box-none" style={[CLIP_BOX, st?.clip]}>
                  <Animated.View
                    style={st?.face}
                    onLayout={(e) => {
                      const { width: w, height: h } = e.nativeEvent.layout;
                      if (vRef.current) vRef.current.face.value = { w, h };
                      setFaceBox((was) => (was.w === w && was.h === h ? was : { w, h }));
                    }}
                  >
                    {/* A plain row in a list is see-through: while it peels it gets its box's ground, so the
                        tray's stripes never show through it (HOUP-774). At rest it is left as it is. */}
                    {frame.flat && !frame.sticker && (peelSide !== null || primed) && (
                      <View pointerEvents="none" className="bg-card" style={[StyleSheet.absoluteFill, place.corners ? cornerStyle(place.corners) : null, place.ground]} />
                    )}
                    <PopRowFace frame={frame} press={press}>
                      {children}
                      {openSide !== null && <LineCatch onPress={closeLine} />}
                    </PopRowFace>
                  </Animated.View>
                </Animated.View>
                {(peelSide !== null || primed) && st && (
                  <Svg pointerEvents="none" style={LIP_BOX} width={faceBox.w + 2 * LIP_ROOM} height={faceBox.h + 2 * LIP_ROOM} onLayout={lipOnScreen}>
                    <G x={LIP_ROOM} y={LIP_ROOM}>
                      <AnimatedPath animatedProps={st.lip} fill={look.lipShade} translateX={PF.lipShadow[0]} translateY={PF.lipShadow[1]} />
                      <AnimatedPath animatedProps={st.lip} fill={isWhite(frame.sticker?.backgroundColor) ? look.flapOnWhite : look.flap} stroke={popInk} strokeWidth={2.5} strokeLinejoin="round" />
                    </G>
                  </Svg>
                )}
              </>
            ) : (
              <PopRowFace frame={frame} press={press}>
                {children}
                {openSide !== null && <LineCatch onPress={closeLine} />}
              </PopRowFace>
            )}
          </Animated.View>
        ) : (
          <Animated.View style={[st?.card, boxFill && !inPlace ? { backgroundColor: boxFill, borderRadius: 16, overflow: 'hidden' } : null]}>
            {well && st && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, faceReach ?? WELL_ROOT, kitFaceStyle(material.kit.face), st.slideFace]} />}
            {/* In its place the sliding row is solid and as wide as its place, in its box's own ground: the fill
                shows only beside it, never through it or past its far edge. Only while it slides. */}
            {!well && faceReach && st && (
              <Animated.View
                pointerEvents="none"
                className="bg-card"
                style={[StyleSheet.absoluteFill, faceReach, place.ground, boxFill ? { backgroundColor: boxFill } : null, st.underlay]}
              />
            )}
            {children}
            {openSide !== null && <LineCatch onPress={closeLine} />}
          </Animated.View>
        )}
      </GestureDetector>
      {/* The lines are drawn at touch-down, both sides, so the commands land with the pull and do not
          wait for the JS side to hear which way it went. Each shows only while its side is pulled. */}
      {peels && peel && (peelSide !== null || primed) && (
        <View pointerEvents="box-none" style={[FILL_ABS, frame && !frame.flat ? FRAME_UNDERLAY : null]}>
          {(['right', 'left'] as const).map((s) =>
            (s === 'right' ? lineRight : lineLeft).length > 0 ? (
              <PeelLine
                key={s}
                state={peel}
                commands={s === 'right' ? lineRight : lineLeft}
                fromLeft={s === 'right'}
                forSide={s === 'right' ? 1 : -1}
                ink={popInk}
                look={look}
                open={openSide === s}
                onChoose={chooseTapped}
                onHit={(at) => stampHit(s === 'right' ? 1 : -1, at)}
              />
            ) : null
          )}
        </View>
      )}
    </Root>
  );
}

/**
 * While a line is open, a tap on the row itself only puts the line away: the
 * tap does nothing else (Hearth 8.2).
 */
function LineCatch({ onPress }: { onPress: () => void }) {
  return <Pressable accessibilityLabel="Close the commands" onPress={onPress} style={CATCH} />;
}
const CATCH = { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 } as const;
const WELL_ROOT = { borderRadius: GRAPHITE_SWIPE.well.radius } as const;
const NO_OUTLINE = { borderWidth: 0 } as const;
// The well keeps its own corners: while it slides, the row goes out past its place, as in the mock, cut only by its card.
const WELL_SLIDING = { overflow: 'visible' } as const;
const FILL_ABS = CATCH;
/** The fold's clip box: the sticker with room all round (see clipStyle). */
const CLIP_BOX = {
  overflow: 'hidden',
  marginLeft: -CLIP_PAD_X,
  marginRight: -CLIP_PAD_X,
  marginTop: -CLIP_PAD_Y,
  marginBottom: -CLIP_PAD_Y,
  paddingLeft: CLIP_PAD_X,
  paddingRight: CLIP_PAD_X,
  paddingTop: CLIP_PAD_Y,
  paddingBottom: CLIP_PAD_Y,
} as const;
/** The folded strip is drawn over the sticker, with room for its outline and its shadow. */
// The sticker sits over the tray and its commands (the commands come up over it only while open).
const CARD_OVER_TRAY = { zIndex: 1 } as const;
/** How long after a let-go that chose Done its stamp may take to hit before the move is done without it. */
const CHOSEN_HIT_GUARD_MS = 2500;
// The mock's strip may hang past the sticker's foot (its reflection leans out) and casts a 3x4 shadow: room for both.
const LIP_ROOM = 14;
// No fill of its own: the row sits on its white list card (Tasks), so its back is grey too.
const isWhite = (c: unknown) => c == null || (typeof c === 'string' && /^#fff(fff)?$/i.test(c));
// A peeling sticker lets its strip hang past its foot, over the gap and the next row (drawn after it).
const PEELING_ROOT = { overflow: 'visible', zIndex: 2 } as const;
const LIP_BOX = { position: 'absolute', left: -LIP_ROOM, top: -LIP_ROOM, right: -LIP_ROOM, bottom: -LIP_ROOM } as const;

/** Marks a layer drawn inline (not its own component) as a touch layer while it is mounted (HOUP-1031). */
function TouchLayerMark({ name }: { name: string }) {
  useTouchLayer(name);
  return null;
}
