// HOUP-68: native port of apps/web/src/components/ui/swipe-actions.tsx
// (Hearth M3: right=complete/left=snooze). The web version hand-rolls pointer
// tracking because the browser gives no gesture primitive; on native,
// react-native-gesture-handler's `Gesture.Pan` + Reanimated own the tracking,
// threshold-crossing tick() haptic, and the clamp/spring-back.
import * as React from 'react';
import { Pressable, StyleSheet, Text, View, type ViewProps } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { G, Path } from 'react-native-svg';
import { GRAPHITE_HOLD, GRAPHITE_SWIPE, POP_HOLD, POP_LIFT, POP_PEEL_FOLD, popHoldShake, popPeelEdge, popPeelFoldAt, popPeelLip, springPhysics } from '@homeup/core';
import { useRedrawOnScreen } from '../lib/redraw-on-screen';
import { cn } from '../lib/cn';
import { commit, select, tick } from '../lib/haptics';
import { popPressLetGo, popPressThud, usePopPress } from '../primitives/pop-press';
import { popHoldPopUp, popHoldShakeOn, popHoldUnwind, usePopHold } from '../primitives/pop-hold';
import { callPopLiftPlace, notePopRowArrived, nudgeRowsAround, openPopLift, setPopPeelCatch, usePopNudge, type LiftAct, type LiftHandle } from './pop-lift';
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
import { kitFaceStyle } from '../lib/kit-face';

const AnimatedPath = Animated.createAnimatedComponent(Path);

const POP_SWIPE_GO = '#8EF0B4';
const POP_SWIPE_STOP = '#FF7FC0';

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

const TRIGGER = 72; // px past which the action fires on release
const PF = POP_PEEL_FOLD;
// Taps on an open line closer than this are one tap.
const TAP_AGAIN_MS = 500;
const FOLD_BACK = springPhysics(PF.back);
const FOLD_PARK = springPhysics(PF.park);
const FOLD_OFF = springPhysics(PF.off);
/** Room around the sticker for the fold's clip, which turns: wide enough that only the fold line ever cuts. */
const CLIP_PAD_X = 120;
const CLIP_PAD_Y = 220;
/** Before the commands are laid out: where their far edges roughly are. */
const EDGES_GUESS = [72, 150];
/** A chosen Done that never left (the store said no): the sticker comes back after this long. */
const DONE_GIVE_UP_MS = POP_PEEL_FOLD.giveUpMs;
const MAX = 200; // px clamp
// Graphite's lit well (GRAPHITE_SWIPE): the row flies out on `fly`, or springs back on `back`.
const WELL_FLY = springPhysics(GRAPHITE_SWIPE.fly);
const WELL_BACK = springPhysics(GRAPHITE_SWIPE.back);
const WELL_HOP = springPhysics(GRAPHITE_SWIPE.icon.hop);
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

export function SwipeActions({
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
  ...props
}: SwipeActionsProps) {
  const offset = useSharedValue(0);
  const [displayOffset, setDisplayOffset] = React.useState(0);
  const crossedTrigger = React.useRef(false);

  const syncDisplayOffset = React.useCallback((value: number) => setDisplayOffset(value), []);
  const fireTick = React.useCallback(() => tick(), []);
  const fireRight = React.useCallback(() => (rightLine?.[0] ? rightLine[0].onPress() : onSwipeRight?.()), [onSwipeRight, rightLine]);
  const fireLeft = React.useCallback(() => (leftLine?.[0] ? leftLine[0].onPress() : onSwipeLeft?.()), [onSwipeLeft, leftLine]);
  const fireLongPress = React.useCallback(() => onLongPress?.(), [onLongPress]);
  const fireHoldStart = React.useCallback(() => onHoldStart?.(), [onHoldStart]);
  const fireHoldEnd = React.useCallback(() => onHoldEnd?.(), [onHoldEnd]);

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
  const rootRef = React.useRef<View>(null);
  // Graphite: the row slides over a lit well and flies out on a finish (swipe-well.tsx).
  const material = useThemeMaterial();
  const well = !popRow && material.kit.swipe === 'well';
  const trigger = well ? GRAPHITE_SWIPE.threshold : TRIGGER;
  const rowW = useSharedValue(0);
  const wellArmed = useSharedValue(0);
  const wellHop = useSharedValue(1);
  const wellLabel = useSharedValue(0);
  // 1 once a flown row's move ran: its place stays empty until the list lets go of it.
  const wellGone = useSharedValue(0);
  const wellDrawn = useRedrawOnScreen();
  /** The side a finish is flying the row out to (1 or -1), 0 when none is. */
  const wellFlying = useSharedValue(0);
  /** 1 from a finish's let-go until the row is back (give-up) or handed to another item: no new pull. */
  const wellBusy = useSharedValue(0);
  /** The row is out of its place (pulled, flying or springing home): the root lets it show past its edge. */
  const [wellOut, setWellOut] = React.useState(false);
  const wellOutUI = useSharedValue(0);
  const flyRight = well && WELL_LEAVES.includes(rightLine?.[0]?.kind ?? '');
  const flyLeft = well && WELL_LEAVES.includes(leftLine?.[0]?.kind ?? '');
  useAnimatedReaction(
    () => (well && Math.abs(offset.value) >= GRAPHITE_SWIPE.threshold ? 1 : 0),
    (now, was) => {
      if (was === null || now === was) return;
      wellArmed.value = now;
      // The mock's arm: the glyph hops from small to full, and the label fades in.
      if (now) {
        wellHop.value = GRAPHITE_SWIPE.icon.from;
        wellHop.value = withSpring(1, WELL_HOP);
      }
      wellLabel.value = withTiming(now, { duration: GRAPHITE_SWIPE.label.fadeMs });
    }
  );
  // The commands each side shows under the peel. The first is what the row
  // already does on a swipe; a second one keeps the line open for a tap.
  const lineRight = React.useMemo<PeelCommand[]>(
    () => rightLine ?? (right && onSwipeRight ? [{ label: right.label ?? 'Done', onPress: onSwipeRight, kind: 'done' }] : []),
    [rightLine, right, onSwipeRight]
  );
  const lineLeft = React.useMemo<PeelCommand[]>(
    () => leftLine ?? (left && onSwipeLeft ? [{ label: left.label ?? 'Later', onPress: onSwipeLeft, kind: 'more' }] : []),
    [leftLine, left, onSwipeLeft]
  );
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

  // The peel (the mock's peelSet): the sticker stays where it is and a fold
  // comes in from the pulled side. `side` is 1 for a pull to the right.
  const fold = useSharedValue(0);
  const side = useSharedValue(0);
  const shown = useSharedValue(0);
  const edges = useSharedValue<number[]>([]);
  // 1 while the line rests open. Its place came from the commands' measured ends, or from a guess when
  // they were not measured yet (a busy phone): when they come in, the line moves to clear them all.
  const parked = useSharedValue(0);
  // Declared before any worklet that reads it: a worklet takes its values when it is made.
  const chosen = useSharedValue(-1);
  useAnimatedReaction(
    () => (parked.value && edges.value.length > 0 ? Math.max(...edges.value) + PF.linePx : -1),
    (line, was) => {
      if (line < 0 || line === was || chosen.value >= 0) return;
      if (Math.abs(fold.value - line) > 0.5) fold.value = withSpring(line, FOLD_PARK);
    }
  );
  const trayWidth = useSharedValue(0);
  const face = useSharedValue({ w: 0, h: 0 });
  // The same size on the JS side: the lip's drawing box is sized in numbers. A "100%" box took the row's
  // own height from its top 6 dp up, so the strip was cut off flat above the row's foot (Guy, Dec 10).
  const [faceBox, setFaceBox] = React.useState({ w: 0, h: 0 });
  const peel = React.useMemo<PeelState>(() => ({ fold, shown, edges, chosen, width: trayWidth, side, parked }), [fold, shown, edges, chosen, trayWidth, side, parked]);
  /** Which side's tray is drawn, on the JS side: only while a row is pulled. */
  const [peelSide, setPeelSide] = React.useState<'right' | 'left' | null>(null);
  /** The finger is down on a peeling row: its tray and lip are drawn ahead, so
   *  a pull shows them from its first frame, not after a busy JS thread
   *  answers which side it is. Cleared when the finger lifts with no pull. */
  const [primed, setPrimed] = React.useState(false);
  /** Which side's line is open for a tap, if any. */
  const [openSide, setOpenSide] = React.useState<'right' | 'left' | null>(null);
  const showSide = React.useCallback((d: number) => {
    setPeelSide(d > 0 ? 'right' : d < 0 ? 'left' : null);
    if (d === 0) {
      setOpenSide(null);
      setPrimed(false);
    }
  }, []);
  const closeLineRef = React.useRef<() => void>(() => {});
  const closeLine = React.useCallback(() => {
    parked.value = 0;
    if (openLineNow === closeLineRef.current) openLineNow = null;
    setPopPeelCatch(null, closeLineRef.current);
    setOpenSide(null);
    if (fold.value > 0 && chosen.value < 0) {
      fold.value = withSpring(0, FOLD_BACK, (done) => {
        if (done) {
          side.value = 0;
          runOnJS(showSide)(0);
        }
      });
    }
    offset.value = withSpring(0, FOLD_BACK);
    setDisplayOffset(0);
    // The shared values never change identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  closeLineRef.current = closeLine;
  const openLine = React.useCallback((d: number) => {
    // Only one line is open anywhere, so opening this one puts the last away.
    closeOpenPeelLine();
    openLineNow = closeLineRef.current;
    setOpenSide(d > 0 ? 'right' : 'left');
    // A touch anywhere else on the page puts the line away, and does nothing more.
    const close = closeLineRef.current;
    rootRef.current?.measureInWindow((x, y, width, height) => {
      if (openLineNow === close) setPopPeelCatch({ rect: { x, y, width, height }, close }, close);
    });
  }, []);
  // A line that is open is put away when the list under it moves.
  React.useEffect(
    () => () => {
      if (openLineNow === closeLineRef.current) openLineNow = null;
      setPopPeelCatch(null, closeLineRef.current);
    },
    []
  );

  /** Lifts the row bare and runs a carrying move at once. False when there is no lift host. */
  const carryRef = React.useRef<(act: LiftAct) => boolean>(() => false);
  const fireAt = React.useCallback(
    (d: number, at: number) => {
      const line = d > 0 ? lineRight : lineLeft;
      const command = line[at];
      // A move the held row carries (Tomorrow): the row is lifted and carried there, as the mock's swipeDo does.
      const carried = command?.kind ? liftActs?.find((a) => a.kind === command.kind && a.leave === 'carry') : undefined;
      if (carried && carryRef.current(carried)) return;
      if (at === 0 && !command) (d > 0 ? onSwipeRight : onSwipeLeft)?.();
      else (command?.onPeel ?? command?.onPress)?.();
    },
    [lineLeft, lineRight, onSwipeLeft, onSwipeRight, liftActs]
  );
  // A carry's place is asked for as soon as the move is chosen, not when the sticker is back down:
  // a screen that has to put its day line up (a whole redraw on a busy phone) does so while the
  // fold goes back, and the carry does not wait on it after (film 848e: 6.5 s from let-go to carry).
  const callCarryPlace = React.useCallback(
    (d: number, at: number) => {
      const command = (d > 0 ? lineRight : lineLeft)[at];
      const carried = command?.kind ? liftActs?.find((a) => a.kind === command.kind && a.leave === 'carry') : undefined;
      if (carried) callPopLiftPlace(carried.carryTo, liftId);
    },
    [lineLeft, lineRight, liftActs, liftId]
  );
  // Chosen at the let-go: the line is drawn if it was not yet (a quick flick), and if its stamp
  // never hits (the line could not draw in time) the move is done anyway, so the row is never left gone.
  const hitGuard = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const hitOnce = React.useRef(false);
  const stampHitRef = React.useRef<(d: number, at: number) => void>(() => {});
  React.useEffect(() => () => { if (hitGuard.current) clearTimeout(hitGuard.current); }, []);
  const noteChosen = React.useCallback(
    (d: number) => {
      hitOnce.current = false;
      showSide(d);
      if (hitGuard.current) clearTimeout(hitGuard.current);
      hitGuard.current = setTimeout(() => {
        hitGuard.current = null;
        stampHitRef.current(d, 0);
      }, CHOSEN_HIT_GUARD_MS);
    },
    [showSide]
  );
  // Done: the stamp's hit. The count goes, the rows round it nudge, and the
  // place stays a beat with the stamp on it before it closes (the mock's swipeDo).
  const giveUp = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(() => () => { if (giveUp.current) clearTimeout(giveUp.current); }, []);
  const stampHit = React.useCallback(
    (d: number, at: number) => {
      if (hitGuard.current) clearTimeout(hitGuard.current);
      hitGuard.current = null;
      // Once per choice: the guard and a late stamp must never finish it twice (a second finish undoes it).
      if (hitOnce.current) return;
      hitOnce.current = true;
      commit();
      if (liftId) holdPopRowLeave(liftId, PF.offRaceMs + PF.goneWaitMs);
      rootRef.current?.measureInWindow((x, y, width, height) => nudgeRowsAround({ x, y, width, height }, { px: -3, waitMs: 0 }, [{ px: 4, waitMs: 0 }]));
      fireAt(d, at);
      if (giveUp.current) clearTimeout(giveUp.current);
      // Still here long after: the finish did not take, so the sticker comes back down.
      giveUp.current = setTimeout(() => {
        hitOnce.current = false;
        chosen.value = -1;
        fold.value = withSpring(0, FOLD_BACK);
        side.value = 0;
        setPeelSide(null);
        setOpenSide(null);
      }, DONE_GIVE_UP_MS);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fireAt, liftId]
  );
  stampHitRef.current = stampHit;

  /** A command on an open line, tapped. */
  const lastTapAt = React.useRef(0);
  const chooseTapped = React.useCallback(
    (at: number) => {
      const d = side.value;
      if (!d || chosen.value >= 0) return;
      // A fast second tap lands before the line is drawn shut: one tap, one command (review).
      const now = Date.now();
      if (now - lastTapAt.current < TAP_AGAIN_MS) return;
      lastTapAt.current = now;
      hitOnce.current = false;
      parked.value = 0;
      if (openLineNow === closeLineRef.current) openLineNow = null;
      setPopPeelCatch(null, closeLineRef.current);
      setOpenSide(null);
      const stamps = d > 0 ? stampRight[at] : stampLeft[at];
      if (stamps) {
        chosen.value = at;
        fold.value = withSpring(face.value.w + PF.offPastPx, FOLD_OFF);
        return;
      }
      // Every other command needs the whole sticker, so it goes back down first.
      callCarryPlace(d, at);
      fold.value = withSpring(0, FOLD_BACK, (done) => {
        // A new touch can cut the spring short: the command still runs (it was chosen).
        if (done) {
          side.value = 0;
          runOnJS(showSide)(0);
        }
        runOnJS(fireAt)(d, at);
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fireAt, showSide, callCarryPlace, stampLeft.join(), stampRight.join()]
  );
  // Graphite: a finish flies the row out, then its move runs: the line's first command, as the
  // peel runs it (Done's onPeel marks it done with no second exit, the row is already gone).
  const flyOnce = React.useRef(false);
  const flyNet = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const flyBack = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearFly = React.useCallback(() => {
    if (flyNet.current) clearTimeout(flyNet.current);
    if (flyBack.current) clearTimeout(flyBack.current);
    flyNet.current = flyBack.current = null;
    wellFlying.value = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const flyDone = React.useCallback(
    (d: number) => {
      if (flyNet.current) clearTimeout(flyNet.current);
      flyNet.current = null;
      wellFlying.value = 0;
      if (flyOnce.current) return;
      flyOnce.current = true;
      wellGone.value = 1;
      commit();
      const command = (d > 0 ? rightLine : leftLine)?.[0];
      (command?.onPeel ?? command?.onPress)?.();
      // Still here long after: the move did not take, so the row comes back.
      flyBack.current = setTimeout(() => {
        flyBack.current = null;
        flyOnce.current = false;
        wellGone.value = 0;
        wellBusy.value = 0;
        offset.value = withSpring(0, WELL_BACK, (done) => {
          if (done) {
            wellOutUI.value = 0;
            runOnJS(setWellOut)(false);
          }
        });
        setDisplayOffset(0);
      }, DONE_GIVE_UP_MS);
    },
    // The shared values never change identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rightLine, leftLine]
  );
  const flyStart = React.useCallback(
    (d: number) => {
      if (flyNet.current) clearTimeout(flyNet.current);
      flyNet.current = setTimeout(() => flyDone(d), WELL_FLY_NET_MS);
    },
    [flyDone]
  );
  // A move that keeps the row runs once it is back, or after `WELL_KEEP_MS` (the row is nearly home by then).
  const keepNet = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const keepSide = React.useRef(0);
  const keepDone = React.useCallback(
    (d: number) => {
      if (!keepNet.current) return;
      clearTimeout(keepNet.current);
      keepNet.current = null;
      (d > 0 ? fireRight : fireLeft)();
    },
    [fireRight, fireLeft]
  );
  const keepStart = React.useCallback(
    (d: number) => {
      // A move still waiting (a second swipe inside the wait) runs now: it is never dropped.
      if (keepNet.current) {
        const was = keepNet.current;
        clearTimeout(was);
        keepNet.current = null;
        (keepSide.current > 0 ? fireRight : fireLeft)();
      }
      keepSide.current = d;
      keepNet.current = setTimeout(() => keepDone(d), WELL_KEEP_MS);
    },
    [keepDone, fireRight, fireLeft]
  );
  React.useEffect(() => () => { if (keepNet.current) clearTimeout(keepNet.current); }, []);
  // A list that hands this row to another item (a recycled cell) gets it back in its place.
  React.useEffect(() => {
    if (!well) return;
    clearFly();
    flyOnce.current = false;
    wellGone.value = 0;
    wellFlying.value = 0;
    wellBusy.value = 0;
    wellOutUI.value = 0;
    setWellOut(false);
    offset.value = 0;
    setDisplayOffset(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liftId, well]);
  React.useEffect(() => clearFly, [clearFly]);
  // The mock's fly is done once the row is off its place (about 0.2 s): its move runs then, not
  // when the spring's long tail settles (film houp731: the well stayed half a second after the row).
  useAnimatedReaction(
    () => (wellFlying.value !== 0 && Math.abs(offset.value) >= Math.max(1, rowW.value) ? wellFlying.value : 0),
    (d, was) => {
      if (!d || d === was) return;
      wellFlying.value = 0;
      runOnJS(flyDone)(d);
    }
  );

  const hold = usePopHold();
  const { clock: holdClock, shake: holdShake, lift: holdLift, still: holdStill } = hold;
  const holdBegin = React.useCallback(() => hold.begin(), [hold]);
  const holdPopNow = React.useCallback(() => hold.pop(), [hold]);
  const holdEnd = React.useCallback(() => hold.end(), [hold]);

  const pan = Gesture.Pan()
    .enabled(!disabled)
    .activeOffsetX([-8, 8])
    .failOffsetY([-16, 16])
    .onBegin(() => {
      'worklet';
      if (!peels) return;
      // A close that was cut short (two closes racing after a tap on Mine) can leave the side set
      // and the fold a pixel or two out: invisible until a press sinks the row and shows the tray's
      // edge above it (films 848e and 848f, a plain tap). Nothing open and nothing chosen: it is shut.
      if (!parked.value && chosen.value < 0 && fold.value < 3 && side.value !== 0) {
        fold.value = 0;
        side.value = 0;
        runOnJS(showSide)(0);
      }
      runOnJS(setPrimed)(true);
    })
    .onFinalize(() => {
      'worklet';
      if (!peels) return;
      // No pull and no open line: a side left over from a close that was cut short goes too.
      if (side.value !== 0 && chosen.value < 0 && !parked.value && fold.value < 0.5) {
        side.value = 0;
        runOnJS(showSide)(0);
      }
      if (side.value === 0) runOnJS(setPrimed)(false);
    })
    .onStart(() => {
      'worklet';
      popPressLetGo(sink, pulled);
      runOnJS(holdEnd)();
      // A row that flew out and whose move ran takes no new pull while the list lets go of it.
      if (well && (wellGone.value || wellBusy.value)) return;
      if (peels && chosen.value < 0) {
        // A pull on a row whose line is open goes on from where its fold is.
        if (openLineNow) runOnJS(closeOpenPeelLine)();
        return;
      }
      runOnJS(closeLine)();
    })
    .onUpdate((event) => {
      'worklet';
      if (peels) {
        if (chosen.value >= 0) return;
        parked.value = 0;
        const x = event.translationX;
        const d = x > 0 ? (countRight > 0 ? 1 : 0) : x < 0 ? (countLeft > 0 ? -1 : 0) : 0;
        if (d !== side.value) {
          // Pulled across to the other side: that side starts from nothing.
          side.value = d;
          shown.value = 0;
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
          // A buzz as a command lands, and a firmer one as the first arms.
          if (mask > was) runOnJS(mask === 1 ? tick : select)();
        }
        return;
      }
      if (well && (wellGone.value || wellBusy.value)) return;
      const next = event.translationX > 0 ? (onSwipeRight ? event.translationX : 0) : onSwipeLeft ? event.translationX : 0;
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
    .onEnd((event) => {
      'worklet';
      if (peels) {
        const d = side.value;
        if (!d || chosen.value >= 0) return;
        const f = fold.value;
        const mask = shown.value;
        let n = 0;
        for (let i = 0; i < 4; i++) n += (mask >> i) & 1;
        // Moving at vd px a second the way it was pulled.
        const vd = event.velocityX * d;
        // One command showing is armed: let go and it is done. A quick flick does the first one too.
        if (n === 1 || (vd > PF.flickPxS && f > PF.flickFoldPx && n < 2)) {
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
        if (n >= 2) {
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
        // The mock's let-go: past the line, or a quick flick past part of it.
        const T = GRAPHITE_SWIPE.threshold;
        const v = event.velocityX;
        const d = o > 0 ? 1 : -1;
        // A flick counts only the way the row was pulled: flicked back toward its place, nothing runs.
        const go = o !== 0 && (Math.abs(o) >= T || (v * d > GRAPHITE_SWIPE.flickPxS && Math.abs(o) > T * GRAPHITE_SWIPE.flickPart));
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
      if (o >= TRIGGER) runOnJS(fireRight)();
      else if (o <= -TRIGGER) runOnJS(fireLeft)();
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
        if (!holdStill) popHoldShakeOn(holdClock, holdShake);
        runOnJS(holdBegin)();
      } else runOnJS(fireHoldStart)();
    })
    .onStart(() => {
      'worklet';
      if (popRow) {
        if (holdStill) holdLift.value = 1;
        else popHoldPopUp(holdClock, holdShake, holdLift);
        runOnJS(holdPopNow)();
      }
      runOnJS(fireLongPress)();
    })
    .onFinalize(() => {
      'worklet';
      if (popRow) runOnJS(holdEnd)();
      else runOnJS(fireHoldEnd)();
    });

  // Pop, with moves to show: the hold lifts the row (pop-lift.tsx). The hold
  // is a pan that only starts once the finger has rested, so the same finger
  // can slide onto one of the stickers and let go there.
  const lifts = popRow && !!liftActs && liftActs.length > 0;
  const [lifted, setLifted] = React.useState(false);
  // The rows next to a sticker that pops or lands get a nudge.
  const nudgeStyle = usePopNudge(rootRef, popRow);
  // Before the row is painted: the copy's room closes in the same frame the row shows, not a few
  // frames after (film 848h: the row and its carried copy showed one under the other for 0.1 s).
  React.useLayoutEffect(() => notePopRowArrived(liftId), [liftId]);
  const liftHandle = React.useRef<LiftHandle | null>(null);
  // Where the row is, measured as the finger lands: the pop must not wait for a measure.
  const heldAt = React.useRef<{ x: number; y: number; width: number; height: number } | null>(null);
  // Turns 1 on the UI thread's frame of the pop: a lift drawn ahead shows then.
  const liftGo = useSharedValue(0);
  // The lift drawn ahead while the hold still shakes, so the pop does not wait for its first draw.
  const ahead = React.useRef<{ handle: LiftHandle | null; timer: ReturnType<typeof setTimeout> | null }>({ handle: null, timer: null });
  const openLift = React.useCallback(
    (x: number, y: number, width: number, height: number, waitFor?: typeof liftGo, pickNow?: LiftAct) => {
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
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [children, frame, hold, liftActs, liftId]
  );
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
  const dropAhead = React.useCallback(() => {
    const a = ahead.current;
    if (a.timer) clearTimeout(a.timer);
    a.timer = null;
    a.handle?.cancel();
    a.handle = null;
  }, []);
  const liftBegin = React.useCallback(() => {
    hold.begin();
    heldAt.current = null;
    dropAhead();
    rootRef.current?.measureInWindow((x, y, width, height) => (heldAt.current = { x, y, width, height }));
    ahead.current.timer = setTimeout(() => {
      ahead.current.timer = null;
      const at = heldAt.current;
      if (!at || liftHandle.current) return;
      ahead.current.handle = openLift(at.x, at.y, at.width, at.height, liftGo);
    }, POP_LIFT.aheadMs);
  }, [dropAhead, hold, liftGo, openLift]);
  const liftNow = React.useCallback(() => {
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
  }, [hold, onLongPress, openLift]);
  const liftCancel = React.useCallback(() => {
    dropAhead();
    hold.end();
  }, [dropAhead, hold]);
  React.useEffect(() => dropAhead, [dropAhead]);
  const liftHover = React.useCallback((x: number, y: number) => liftHandle.current?.hover(x, y), []);
  const liftRelease = React.useCallback(() => {
    if (liftHandle.current) liftHandle.current.release();
    else hold.end();
  }, [hold]);
  const liftPan = Gesture.Pan()
    .enabled(!disabled && lifts)
    .activateAfterLongPress(POP_HOLD.ms)
    .onBegin(() => {
      'worklet';
      liftGo.value = 0;
      if (!holdStill) popHoldShakeOn(holdClock, holdShake);
      runOnJS(liftBegin)();
    })
    .onStart(() => {
      'worklet';
      liftGo.value = 1;
      if (holdStill) holdLift.value = 1;
      else popHoldPopUp(holdClock, holdShake, holdLift);
      runOnJS(liftNow)();
    })
    .onUpdate((event) => {
      'worklet';
      if (Math.abs(event.translationX) + Math.abs(event.translationY) > LONG_PRESS_SLOP_PX) runOnJS(liftHover)(event.absoluteX, event.absoluteY);
    })
    .onFinalize((_event, success) => {
      'worklet';
      if (success) runOnJS(liftRelease)();
      else {
        popHoldUnwind(holdClock, holdShake, holdLift);
        runOnJS(liftCancel)();
      }
    });

  // Graphite, with moves to show: the hold lifts the row into the tray (graphite-hold-tray.tsx).
  const kitHold = material.kit.hold;
  // The tray's host is drawn in the app's window: a row inside a sheet (its own window) keeps its long press.
  const inSheet = !!useBottomSheetContext();
  const section = useSectionId();
  const trays = !popRow && !inSheet && kitHold === 'tray' && !!liftActs && liftActs.length > 0;
  const openTray = React.useCallback(() => {
    const acts = trayActsFrom(liftActs ?? []);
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
  }, [children, liftActs, onLongPress, section]);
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

  // The strip of the sticker's back that lies folded over in front of it.
  // The lip mounts as the pull starts: worked out again once it is on the screen (redraw-on-screen.ts).
  const lipDrawn = useRedrawOnScreen();
  // A tray drawn ahead at touch-down stays hidden until the row is pulled:
  // a plain press sinks the face onto its drop and would show the hatch.
  // Every peel style reads it: a redraw of the row from the store (Mine's avatar coming in) put
  // the fold's clip and face back to an old answer, the line's place, with the fold at 0
  // (848u-848w logs: a plain tap showed an empty strip of the line's width, for good).
  const trayDrawn = useRedrawOnScreen();
  const cardStyle = useAnimatedStyle(() => {
    const k = (trayDrawn.drawn.value, hold.shake.value);
    const j = popHoldShake(hold.clock.value);
    const up = hold.lift.value;
    // A peeling row never moves: only its fold does (below).
    const o = peels ? 0 : offset.value;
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
  const clipStyle = useAnimatedStyle(() => {
    const f = (trayDrawn.drawn.value, fold.value);
    const d = side.value;
    if (!peels || f < 0.5 || !d) return { transform: [{ translateX: 0 }, { rotate: '0rad' }] };
    const edge = popPeelEdge(f, face.value.h);
    const t = d * (edge.x + CLIP_PAD_X);
    return { transformOrigin: d > 0 ? 'left center' : 'right center', transform: [{ translateX: t }, { rotate: `${d * edge.lean}rad` }] };
  });
  const faceStyle = useAnimatedStyle(() => {
    const f = (trayDrawn.drawn.value, fold.value);
    const d = side.value;
    const { w, h } = face.value;
    if (!peels || f < 0.5 || !d) return { transform: [{ translateX: 0 }, { translateY: 0 }, { rotate: '0rad' }] };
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
  const trayStyle = useAnimatedStyle(() => ({ opacity: trayDrawn.drawn.value >= 0 && side.value !== 0 && fold.value > 0.5 ? 1 : 0 }));
  // A redraw of the row (the line mounting or closing) can put an animated box back to its first
  // look on a phone (the tray hidden, the lip empty) with nothing on the UI side changing after it:
  // work both out again once each redraw is on the screen.
  // Every redraw, not only the peel's own: the row's data can redraw it too.
  // Not only peels: the sliding row's place (cardStyle) reads it too, so a redraw mid-slide or after a
  // spring home never leaves a plain row standing out of its place (a Graphite Home row stuck open, HOUP-774).
  React.useEffect(() => {
    if (!peels) return;
    trayDrawn.onScreen();
    lipDrawn.onScreen();
  });
  // A plain row: once it is back at rest (not on every drag frame's redraw), and when its place changes.
  const atRest = displayOffset === 0;
  React.useEffect(() => {
    if (!peels && atRest) trayDrawn.onScreen();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peels, atRest, place.reach, place.corners]);
  const lipProps = useAnimatedProps(() => ({ d: lipDrawn.drawn.value >= 0 && peels && side.value !== 0 ? popPeelLip(fold.value, face.value.w, face.value.h, side.value) || 'M0 0' : 'M0 0' }));

  React.useEffect(() => {
    const past = Math.abs(displayOffset) >= trigger;
    // Arming clicks firm; pulling back under the line clicks softer (disarmed).
    if (past && !crossedTrigger.current) fireTick();
    else if (!past && crossedTrigger.current && displayOffset !== 0) select();
    crossedTrigger.current = past;
  }, [displayOffset, fireTick, trigger]);

  const abs = Math.abs(displayOffset);
  const active = abs >= trigger;
  const cfg = displayOffset > 0 ? right : displayOffset < 0 ? left : undefined;

  // Underlay content (icon/label/direction) is fine to lag slightly on JS
  // state, but the underlay must *disappear* the instant offset.value
  // returns to 0 on the UI thread — retain the last-shown cfg/direction so
  // the opacity-driven unmount below never races an empty render.
  const lastEntryRef = React.useRef<{ cfg: SwipeConfig; positive: boolean } | undefined>(undefined);
  if (cfg) lastEntryRef.current = { cfg, positive: displayOffset > 0 };
  const entry = lastEntryRef.current;

  const underlayStyle = useAnimatedStyle(() => ({ opacity: (trayDrawn.drawn.value, offset.value !== 0 ? 1 : 0) }));
  // The well's row wears the kit's face while it slides: at rest it is the card's.
  const slideFaceStyle = useAnimatedStyle(() => ({ opacity: (wellDrawn.drawn.value, offset.value !== 0 && !wellGone.value ? 1 : 0) }));
  const wellShownStyle = useAnimatedStyle(() => ({ opacity: (wellDrawn.drawn.value, wellGone.value ? 0 : 1) }));
  const wellShown = well && !!entry;
  const wellSideNow = entry?.positive;
  // In a box that holds rows (RowHost), the row's place is the box's whole width: every fill and the
  // sliding face reach out to the box's sides and wear its corners (a clipping card's own corners cut them).
  const inPlace = place.reach != null;
  // The root takes the place's whole width and corners and clips to them: the fills fill it, and a row that
  // slides is cut at its place's edges, never past its card (HOUP-774).
  const placeRoot = React.useMemo(
    () =>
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
        : null,
    [place.reach, place.corners, peels]
  );
  const placeStyle = React.useMemo(() => (place.corners && inPlace ? { overflow: 'hidden' as const, ...cornerStyle(place.corners) } : null), [place.corners, inPlace]);
  // The sliding row's own ground, as wide as its place (it sits inside the root's side room).
  const faceReach = React.useMemo(
    () => (place.reach && placeStyle && !peels ? { ...placeStyle, left: -place.reach.left, right: -place.reach.right } : null),
    [place.reach, placeStyle, peels]
  );
  React.useEffect(() => {
    if (wellShown) wellDrawn.onScreen();
    // The well's styles are worked out again when it mounts or turns to the other side, not on every drag frame.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wellShown, wellSideNow]);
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
  const night = !!usePopPage().night;
  const iconTone = entry && React.isValidElement(entry.cfg.icon)
    ? (entry.cfg.icon.props as { className?: string }).className
    : undefined;

  return (
    <Animated.View
      ref={rootRef}
      collapsable={false}
      className={cn('relative overflow-hidden rounded-2xl', className)}
      {...props}
      // A lifted row is drawn above the app by the lift host: its place stays, empty.
      style={[frame && !frame.flat ? FRAME_ROOM : null, props.style, well && wellOut ? WELL_SLIDING : null, frame && !frame.flat && (peelSide !== null || primed) ? PEELING_ROOT : null, placeRoot, lifted ? { opacity: 0 } : null, popRow ? nudgeStyle : null]}
      onLayout={(e) => {
        rowW.value = e.nativeEvent.layout.width - (place.reach && !peels ? place.reach.left + place.reach.right : 0);
        place.measure();
        props.onLayout?.(e);
      }}
    >
      {/* Always under a peeling row (one view and one drawn pattern), so a pull shows it from its
          first frame; hidden until the row is pulled. */}
      {peels && (
        <Animated.View pointerEvents="none" style={[FILL_ABS, frame && !frame.flat ? FRAME_UNDERLAY : null, placeStyle, trayStyle]} onLayout={trayDrawn.onScreen}>
          <PeelTray
            state={peel}
            ink={popInk}
            night={night}
            corners={place.corners ? cornerStyle(place.corners) : undefined}
          />
        </Animated.View>
      )}
      {well && entry && (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, placeStyle, wellShownStyle]}>
          <SwipeWell
            square={inPlace}
            offset={offset}
            armed={wellArmed}
            hop={wellHop}
            labelOn={wellLabel}
            drawn={wellDrawn.drawn}
            side={entry.positive ? 1 : -1}
            active={active}
            what={wellSide(entry.positive, entry.cfg)}
          />
        </Animated.View>
      )}
      {!peels && !well && entry && (
        <Animated.View
          style={[
            underlayStyle,
            frame && !frame.flat ? FRAME_UNDERLAY : null,
            boxFill
              ? {
                  borderWidth: 2,
                  borderColor: popInk,
                  borderRadius: 16,
                  // Pop: a bright sticker block, mint to finish, pink to remove.
                  backgroundColor: entry.positive ? POP_SWIPE_GO : POP_SWIPE_STOP,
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
          <Animated.View style={[CARD_OVER_TRAY, cardStyle]}>
            {peels ? (
              <>
                <Animated.View pointerEvents="box-none" style={[CLIP_BOX, clipStyle]}>
                  <Animated.View
                    style={faceStyle}
                    onLayout={(e) => {
                      const { width: w, height: h } = e.nativeEvent.layout;
                      face.value = { w, h };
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
                {(peelSide !== null || primed) && (
                  <Svg pointerEvents="none" style={LIP_BOX} width={faceBox.w + 2 * LIP_ROOM} height={faceBox.h + 2 * LIP_ROOM} onLayout={lipDrawn.onScreen}>
                    <G x={LIP_ROOM} y={LIP_ROOM}>
                      <AnimatedPath animatedProps={lipProps} fill={night ? 'rgba(6,0,14,0.45)' : 'rgba(22,22,22,0.24)'} translateX={PF.lipShadow[0]} translateY={PF.lipShadow[1]} />
                      <AnimatedPath animatedProps={lipProps} fill={night ? PF.flap.night : isWhite(frame.sticker?.backgroundColor) ? PF.flap.dayOnWhite : PF.flap.day} stroke={popInk} strokeWidth={2.5} strokeLinejoin="round" />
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
          <Animated.View style={[cardStyle, boxFill && !inPlace ? { backgroundColor: boxFill, borderRadius: 16, overflow: 'hidden' } : null]}>
            {well && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, faceReach ?? WELL_ROOT, kitFaceStyle(material.kit.face), slideFaceStyle]} />}
            {/* In its place the sliding row is solid and as wide as its place, in its box's own ground: the fill
                shows only beside it, never through it or past its far edge. Only while it slides. */}
            {!well && faceReach && (
              <Animated.View
                pointerEvents="none"
                className="bg-card"
                style={[StyleSheet.absoluteFill, faceReach, place.ground, boxFill ? { backgroundColor: boxFill } : null, underlayStyle]}
              />
            )}
            {children}
            {openSide !== null && <LineCatch onPress={closeLine} />}
          </Animated.View>
        )}
      </GestureDetector>
      {/* The lines are drawn at touch-down, both sides, so the commands land with the pull and do not
          wait for the JS side to hear which way it went. Each shows only while its side is pulled. */}
      {peels && (peelSide !== null || primed) && (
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
                night={night}
                open={openSide === s}
                onChoose={chooseTapped}
                onHit={(at) => stampHit(s === 'right' ? 1 : -1, at)}
              />
            ) : null
          )}
        </View>
      )}
    </Animated.View>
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
