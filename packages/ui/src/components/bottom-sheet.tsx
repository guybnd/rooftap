// HOUP-68: native port of apps/web/src/components/ui/bottom-sheet.tsx. The
// web primitive hand-rolls portal/backdrop/transition/drag-dismiss/Android-
// back on top of base-ui's headless Dialog; RN's `Modal` already owns the
// portal + backdrop + Android hardware-back (`onRequestClose`) natively.
//
// HOUP-202: RN's `Modal` renders its content in a separate native window
// (most visibly on Android), which sits outside the app-root
// `GestureHandlerRootView` (apps/mobile/src/app/_layout.tsx) — so the drag
// handle's pan gesture was wired correctly but never fired, because
// react-native-gesture-handler had no root to attach to inside the Modal.
// Each Modal branch needs its own nested `GestureHandlerRootView`. Also:
// Modal's `animationType="slide"` translates the whole Modal tree together,
// so the backdrop translated up in lockstep with the sheet, showing a hard
// edge (the backdrop's own top edge) sweeping up the screen — that's the
// "sharp delineation ahead of the sheet". The transition is now driven by
// hand: `animationType="none"` + independent Reanimated values for the
// scrim's opacity and the sheet's translateY, per Hearth MO's "Pull tab"
// choreography (.docs/design/hearth.md).
//
// HOUP-132: the sheet surface is a "glass" material (per the audit of
// globals.css's --glass-*/--card-shadow tokens) — background/border color
// and elevation come from useThemeMaterial() rather than the flat
// bg-popover/border-border classes.
//
// HOUP-244: native port of web's keyboard-float behaviour
// (apps/web/src/hooks/use-keyboard-inset.ts + item-form-sheet.tsx/
// capture-sheet.tsx's `{ bottom: keyboardInset, maxHeight: calc(...) }`).
// use-keyboard-offset.ts is the native analogue of the web hook; the offset
// is composed into translateY (floats the sheet above the keyboard) and
// subtracted from maxHeight (shrinks it to match), same as web. Lands here
// once so every BottomSheet/ItemFormSheet/Sheet caller inherits it — callers
// with no text input (menus/pickers) are unaffected since the keyboard never
// opens for them.
//
// HOUP-274: the hook is backed by react-native-keyboard-controller (not bare
// Reanimated) because this Modal is a separate native window on Android —
// see use-keyboard-offset.ts and the root KeyboardProvider in
// apps/mobile/src/app/_layout.tsx.
//
// The Modal's first frame on Android is laid out at the screen height minus
// the status and navigation bars (RN's ModalHostViewComponentDescriptor
// seeds it from getEncodedScreenSizeWithoutVerticalInsets); only once the
// edge-to-edge dialog window attaches does it re-lay out at full height. A
// `max-h-[88%]` sheet resolved against the short frame came out ~40dp
// shorter, so a sheet that fills its cap (the More sheet) clipped its last
// row, then grew under the finger. The content root is sized to the app's
// own frame (useSafeAreaFrame, the same edge-to-edge window) from the first
// frame instead, and the wrappers shrink so an over-tall body scrolls in a
// BottomSheetScrollView rather than overflowing the cap.
import * as React from 'react';
import { Keyboard, Modal, Pressable, processColor, useWindowDimensions, View, type ViewProps } from 'react-native';
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
  type GestureType,
  type NativeGesture,
  type PanGesture,
} from 'react-native-gesture-handler';
import Animated, {
  Easing,
  interpolateColor,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaFrame, useSafeAreaInsets } from 'react-native-safe-area-context';
import { cn } from '../lib/cn';
import { tick } from '../lib/haptics';
import { useLatestCallback } from '../lib/use-latest-callback';
import { useKeyboardOffset } from '../hooks/use-keyboard-offset';
import { useThemeMaterial } from '../theme/theme-provider';
import { usePopPage } from '../theme/sketch';
import { PopFlyHost } from './pop-lift';
import { PopSweepContext } from './arrive';
import { POP_GROW, POP_INK, POP_SHEET_FLOAT, POP_SLAP, VAPOR, popGrowDrag, popGrowFrame, popGrowFromRadius, popGrowGhost, popGrowRelease, popGrowSpan, springPhysics, type PopGrowShape } from '@homeup/core';
import { takePopGrowSource, type PopGrowSource } from '../primitives/pop-grow-source';
import { PopGrowContext, type PopGrowState } from './pop-grow';
import { popStageScale } from '../primitives/pop-stage';

const GROW_OPEN_PHYSICS = springPhysics(POP_GROW.spring);
const GROW_CLOSE_PHYSICS = springPhysics({ response: POP_GROW.spring.response, damping: Math.max(POP_GROW.spring.damping, POP_GROW.closeDamping) });
// The mock's spring stops once it is within 0.0008 of its end and slower than 0.02 a second (10-engine.js).
// Reanimated's default stop is far tighter, so the shrink's last, unseen part held the sheet's box over the
// card for half a second on the phone. As a share of the spring's starting energy (stiffness about 300 for
// the mock's response) that is about 1e-6.
const MOCK_SPRING_END = 1e-6;
const GROW_OPEN = { ...GROW_OPEN_PHYSICS, energyThreshold: MOCK_SPRING_END };
const GROW_CLOSE = { ...GROW_CLOSE_PHYSICS, energyThreshold: MOCK_SPRING_END };
/** Two frames: a sticker and the box that stands in for it swap with this much overlap, so neither leaves a gap. */
const GROW_SWAP_MS = 34;
/** The closing box starts to fade off its sticker this close to it (pt). */
const GROW_LANDED_PX = 24;
/** How long the closing box takes to fade off the sticker it landed on (ms). */
const GROW_FADE_MS = 120;
/** A Pop sheet's top corners (rounded-t-2xl at the phone's 14 px rem). */
const POP_SHEET_RADIUS = 14;

// HOUP-247: shares the live inner-scroll offset (and the scroller's own
// native gesture) between `BottomSheet`'s whole-surface dismiss pan and
// `BottomSheetScrollView` — the pan needs to know when the scroller is at top
// (to take over the drag) and needs the scroller's `Gesture.Native()` so RNGH
// can run the two gestures simultaneously instead of one blocking the other
// (`simultaneousWithExternalGesture` takes the other gesture object directly,
// not a ref to the view). Mirrors the small-context pattern in `sheet.tsx`.
// Not exported from the package index — internal wiring between these two
// files only.
//
// HOUP-275: `dismissGestureRef` publishes the dismiss pan itself so a custom
// pan-based component rendered inside a `BottomSheet` (a date/time wheel, a
// drag-to-adjust number field) can declare `.blocksExternalGesture(ctx.
// dismissGestureRef)` and make the dismiss pan wait for its own pan to fail,
// instead of racing it on activation thresholds. A component that renders a
// same-axis `Gesture.Pan()` inside a sheet and skips this contract will have
// a fast flick on it randomly hijacked by the sheet's dismiss — use the
// `useSheetDismissBlock` helper below rather than re-deriving the ref plumbing.
interface BottomSheetContextValue {
  scrollOffset: SharedValue<number>;
  nativeGesture: NativeGesture;
  dismissGestureRef: React.MutableRefObject<GestureType | undefined>;
}

const BottomSheetContext = React.createContext<BottomSheetContextValue | null>(null);

export function useBottomSheetContext(): BottomSheetContextValue | null {
  return React.useContext(BottomSheetContext);
}

/**
 * Opt-in for a custom pan-based component (e.g. `ScrollField`,
 * `DragNumberField`) rendered inside a `BottomSheet` — makes the sheet's
 * dismiss pan wait for this gesture to fail, so a same-axis drag on the
 * component never races the sheet's whole-surface dismiss. A no-op outside a
 * `BottomSheet` (`ctx === null`), so it's safe to apply unconditionally.
 * Pass a gesture built in `React.useMemo`: the link is then made once per
 * gesture, not added again on every render.
 */
export function useSheetDismissBlock(gesture: PanGesture): PanGesture {
  const dismissRef = useBottomSheetContext()?.dismissGestureRef;
  return React.useMemo(() => (dismissRef ? gesture.blocksExternalGesture(dismissRef) : gesture), [gesture, dismissRef]);
}

export interface BottomSheetProps extends ViewProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
  /** Render the built-in drag handle. Default true. */
  showHandle?: boolean;
  handleClassName?: string;
  handleIndicatorClassName?: string;
  overlayClassName?: string;
  /** Float above the keyboard + shrink to fit (HOUP-244). Default true. */
  keyboardAware?: boolean;
  /**
   * Content can grow while the keyboard is up (the item sheet's More): cap
   * at the space above the keyboard, not at the height the sheet rested at
   * before the keyboard opened. Default false.
   */
  keyboardGrows?: boolean;
  /** Replaces the backdrop tap's close (the item sheet puts the keyboard away first). */
  onBackdropPress?: () => void;
  /** Pop: a card inset from the sides and the foot, round on every corner (the Add sheet; core POP_SHEET_FLOAT). */
  popFloat?: boolean;
}

/** Sheet's resting cap — 88% of the window, absent any keyboard. */
const MAX_HEIGHT_FRACTION = 0.88;

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

// Hearth MO tokens (packages/core's MOTION_DURATIONS_MS/MOTION_EASE), ported
// to Reanimated — core's copy is a CSS duration/cubic-bezier string, not a
// worklet-usable curve, so the values are mirrored here by hand.
const MOTION_SLOW_MS = 300; // sheet open travel
const MOTION_FAST_MS = 150; // backdrop fade
const MOTION_BASE_MS = 200; // cancelled-drag snap-back
const MOTION_EXIT_MS = 250; // sheet close travel
const SWIFT_OUT = Easing.bezier(0.16, 1, 0.3, 1);
const EASE_IN = Easing.bezier(0.42, 0, 1, 1);

/** Hearth MO "Pull tab": flick past 30% of the sheet's own height dismisses. */
const DISMISS_FRACTION = 0.3;
const DISMISS_VELOCITY = 800;
// Belt-and-suspenders fallback for the (never-observed) case where the window
// height itself reports 0 — the sheet is capped at max-h-[88%], so the window
// height alone is always a safe "fully off-screen" position.
const OFFSCREEN_FALLBACK = 600;

/**
 * A closed sheet renders nothing: its body (gestures, animated styles,
 * keyboard tracking) mounts when it opens and leaves once its close
 * animation ends. Screens keep many closed sheets mounted, and each one
 * ran all of that on every render of its owner, including on every tab
 * switch for the tab bar's own two.
 */
/**
 * A sticker's fill as `rgba(...)`, which the UI thread's colour blend can read. A fill in another form
 * (a theme's oklch or hsl string) made the blend throw on every frame, and the grown sheet never drew
 * (the NOW card's sheet on the phone, PR 867). Null for no fill or one React Native cannot read.
 */
function growFill(color: string | null): string | null {
  if (!color) return null;
  const n = processColor(color);
  if (typeof n !== 'number') return null;
  const a = ((n >>> 24) & 255) / 255;
  return `rgba(${(n >>> 16) & 255}, ${(n >>> 8) & 255}, ${n & 255}, ${a})`;
}

export function BottomSheet(props: BottomSheetProps) {
  const gate = React.useContext(SheetPresenceContext);
  const [present, setPresent] = React.useState(props.open);
  if (props.open && !present) setPresent(true);
  const onHidden = React.useCallback(() => {
    setPresent(false);
    gate?.onHidden();
  }, [gate]);
  if (!present) return null;
  return (
    // A sheet nested in this one's content answers to its own gate, not to ours.
    <SheetPresenceContext.Provider value={null}>
      {/* Every sheet slides in, also one that mounts already open: most
          owners mount or key a sheet as they open it (a row's hold menu,
          an editor keyed by its item), and those used to appear in one frame. */}
      <SheetBody {...props} animateIn onHidden={onHidden} />
    </SheetPresenceContext.Provider>
  );
}

interface SheetPresenceValue {
  /** The sheet under the gate finished its close animation. */
  onHidden: () => void;
}

const SheetPresenceContext = React.createContext<SheetPresenceValue | null>(null);

/**
 * Renders `children` only while `open`, and while the BottomSheet inside
 * them plays its close animation. Wrap a whole sheet component (its hooks,
 * its menu body) in it, so a closed menu costs nothing when its owner
 * re-renders: a row's quick menu, a date picker, an editor kept mounted on
 * a screen. Without it the owner's every render runs the sheet component's
 * hooks and builds its body, though BottomSheet then draws nothing.
 *
 * The first BottomSheet under the gate (not one nested in its content)
 * tells it when it has closed. A gate with no BottomSheet in it stays
 * mounted once opened, as if it weren't there.
 */
export function SheetPresence({ open, children }: { open: boolean; children: React.ReactNode }) {
  const [present, setPresent] = React.useState(open);
  if (open && !present) setPresent(true);
  const openRef = React.useRef(open);
  openRef.current = open;
  const value = React.useMemo<SheetPresenceValue>(
    () => ({
      onHidden: () => {
        // A sibling sheet closing while ours is still open keeps us here.
        if (!openRef.current) setPresent(false);
      },
    }),
    []
  );
  if (!present) return null;
  return <SheetPresenceContext.Provider value={value}>{children}</SheetPresenceContext.Provider>;
}

/** `SheetPresence` for a component: `withSheetPresence(TaskQuickMenu)` renders nothing while its `open` prop is false. */
export function withSheetPresence<P extends { open: boolean }>(Component: React.ComponentType<P>): React.ComponentType<P> {
  function Gated(props: P) {
    return (
      <SheetPresence open={props.open}>
        <Component {...props} />
      </SheetPresence>
    );
  }
  Gated.displayName = `withSheetPresence(${Component.displayName ?? Component.name ?? 'Sheet'})`;
  return Gated;
}

function SheetBody({
  open,
  onOpenChange,
  children,
  className,
  style,
  showHandle = true,
  handleClassName,
  handleIndicatorClassName,
  overlayClassName,
  keyboardAware = true,
  keyboardGrows = false,
  onBackdropPress,
  popFloat = false,
  animateIn,
  onHidden,
  ...props
}: BottomSheetProps & { animateIn: boolean; onHidden: () => void }) {
  const insets = useSafeAreaInsets();
  const popPage = usePopPage();
  const frame = useSafeAreaFrame();
  const material = useThemeMaterial();
  const { height: windowHeight } = useWindowDimensions();
  const offscreenFallback = windowHeight || OFFSCREEN_FALLBACK;
  const keyboardOffset = useKeyboardOffset(insets.bottom, keyboardAware);
  const [visible, setVisible] = React.useState(open);
  const sheetHeight = useSharedValue(0);
  // HOUP-244 (Minor fix): the caller's actual resting height — snapshotted
  // from `sheetHeight` while the keyboard is closed, frozen once it opens —
  // so the keyboard-open shrink below is derived from what THIS caller
  // actually rests at (its own `max-h-*` cap, or shorter content), not a
  // hardcoded 88% fraction that ignores callers with a smaller resting cap
  // (e.g. searchable-picker's `max-h-[75%]`).
  const restingHeight = useSharedValue(0);
  const translateY = useSharedValue(open && !animateIn ? 0 : offscreenFallback);
  const scrimOpacity = useSharedValue(open && !animateIn ? 1 : 0);
  const crossedDismiss = useSharedValue(false);
  const scrollOffset = useSharedValue(0);
  const nativeGesture = React.useMemo(() => Gesture.Native(), []);
  const dismissGestureRef = React.useRef<GestureType | undefined>(undefined);
  // Cumulative translationY at the moment the at-top gate opened this drag —
  // see panGesture.onUpdate below for why this is needed to avoid a jump.
  const dragBaseline = useSharedValue(0);
  const wasGated = useSharedValue(true);
  const bottomSheetContext = React.useMemo(
    () => ({ scrollOffset, nativeGesture, dismissGestureRef }),
    [scrollOffset, nativeGesture]
  );
  const close = React.useCallback(() => onOpenChange(false), [onOpenChange]);
  // A sticker that lifted off this sheet's field is drawn in this sheet's
  // window: the window stays, with the sheet gone, until it has landed.
  const flying = React.useRef(false);
  const gone = React.useRef(false);
  // The latest `open`, for a hide that arrives from the UI thread after the sheet was opened again.
  const openNow = React.useRef(open);
  openNow.current = open;
  const hide = React.useCallback(() => {
    // Opened again while its close ran out: a late hide would take the sheet away with `open` still true.
    if (openNow.current) return;
    if (flying.current) {
      gone.current = true;
      return;
    }
    setVisible(false);
    onHidden();
  }, [onHidden]);
  const onFly = React.useCallback(
    (busy: boolean) => {
      flying.current = busy;
      if (!busy && gone.current) {
        gone.current = false;
        hide();
      }
    },
    [hide]
  );
  const fireTick = React.useCallback(() => tick(), []);

  // Pop, round 2 "open" (picked A): a sheet a sticker's tap opened grows out of that sticker instead of
  // sliding up, and a drag down shrinks it back into it (core pop-grow.ts, the mock's numbers). The sheet
  // keeps its own layout: its visible box is a scale and a shift of it, clipped to the grow's height.
  const growSource = React.useRef<PopGrowSource | null>(null);
  /** The source's fill, for the UI thread (the source itself holds a React node and a function, which worklets cannot copy). */
  const growColor = useSharedValue<string | null>(null);
  const [growClone, setGrowClone] = React.useState<React.ReactNode>(null);
  /** 1 while the sheet is grown out of a sticker (from the first frame of the open to the end of the close). */
  const growOn = useSharedValue(0);
  // JS's own copy of the grow's state. On Reanimated 4 a JS write to a shared value is scheduled onto the
  // UI thread, so reading it back on JS (the open effect, onLayout) can return the old value: the first
  // layout then never started the grow and the sheet slid up as usual (phone frames, PR 867).
  const growJS = React.useRef({ on: false, shaped: false, resting: false });
  const setGrowResting = React.useCallback((resting: boolean) => {
    growJS.current.resting = resting;
  }, []);
  /** 1 while the grow moves (opening, a drag, closing); 0 while it rests open, where the sheet is drawn as usual. */
  const growActive = useSharedValue(0);
  const growShape = useSharedValue<PopGrowShape | null>(null);
  const growP = useSharedValue(1);
  const growP0 = useSharedValue(1);
  const growV0 = useSharedValue(0);
  /** 1 while the box shrinks back into its sticker. */
  const growClosing = useSharedValue(0);
  /** The box's own fade as it lands on its sticker at the end of a close (1 = drawn). */
  const growFade = useSharedValue(1);
  // The sheet goes away under the sticker as it comes off the field: set going as the sticker is
  // first drawn, on the UI thread's clock (the owner's own close can be a long way behind a busy JS thread).
  // Set once a sticker lifted off this sheet's field (the slap): the sheet is gone already, so its close
  // never shrinks it back into what it grew out of.
  const flyLifted = React.useRef(false);
  const onFlyLift = React.useCallback(() => {
    flyLifted.current = true;
    // The keyboard goes once the sticker is down. Left to the owner's close it stayed up for seconds
    // over the page; put away as the sticker lifts, it resized this window under the flight and
    // the phone drew almost none of it.
    setTimeout(() => Keyboard.dismiss(), POP_SLAP.field.liftMs + POP_SLAP.field.flyMs + POP_SLAP.hitMs + 120);
    // A whole window down: with the keyboard up the sheet floats above it and is capped shorter,
    // so its own height was not far enough and it stayed in view until the owner closed it.
    const offscreen = offscreenFallback;
    if (growJS.current.on) {
      // Grown out of the +: from here it is a plain sheet leaving (its look at rest is the same), with the
      // plain scrim taking over from the grow's and the page behind easing back to its full size.
      scrimOpacity.value = 1;
      growOn.value = 0;
      growActive.value = 0;
      popStageScale.value = withDelay(POP_SLAP.field.liftMs, withTiming(1, { duration: MOTION_EXIT_MS, easing: EASE_IN }));
    }
    translateY.value = withDelay(POP_SLAP.field.liftMs, withTiming(offscreen, { duration: MOTION_EXIT_MS, easing: EASE_IN }));
    scrimOpacity.value = withDelay(POP_SLAP.field.liftMs, withTiming(0, { duration: MOTION_FAST_MS, easing: EASE_IN }));
  }, [offscreenFallback, translateY, scrimOpacity, growOn, growActive]);
  /** Round 2 "roof": grown out of the roof + button; its copy flies into the head's badge. */
  const growFab = useSharedValue(0);
  const sheetBox = React.useRef<View | null>(null);
  const badge = React.useRef<View | null>(null);
  /** Where the badge rests in the sheet (its layout, not its transforms). */
  const badgeAt = useSharedValue<{ x: number; y: number; width: number; height: number } | null>(null);
  const measureBadge = React.useCallback(() => {
    const b = badge.current;
    const box = sheetBox.current;
    if (!b || !box) return;
    b.measureLayout(box, (x, y, width, height) => {
      badgeAt.value = { x, y, width, height };
    });
  }, [badgeAt]);
  const growState = React.useMemo<PopGrowState>(
    () => ({ p: growP, active: growActive, fab: growFab, badge, onBadgeLayout: measureBadge }),
    [growP, growActive, growFab, measureBadge]
  );
  const windowH = frame.height || windowHeight;
  // Pop's floating Add sheet: inset from the sides and the foot (above the system bar), round on every corner.
  const float = material.pop && popFloat;
  const floatX = float ? POP_SHEET_FLOAT.inset : 0;
  const floatFoot = float ? insets.bottom + POP_SHEET_FLOAT.inset : 0;
  const radiusTop = float ? POP_SHEET_FLOAT.radius : POP_SHEET_RADIUS;
  const radiusFoot = float ? POP_SHEET_FLOAT.radius : 0;
  /** The outer box's border above and below its insides (the clip caps the insides only). */
  const edgeY = float ? 2 * POP_SHEET_FLOAT.border : material.pop ? 3 : 0;
  const sheetFill = material.pop
    ? material.scheme === 'dark'
      ? float
        ? POP_SHEET_FLOAT.night.fill
        : VAPOR.ground
      : popPage.tints.ground
    : material.glassBg;
  const startGrow = React.useCallback(
    (to: { x: number; y: number; width: number; height: number }) => {
      const src = growSource.current;
      if (!src) return;
      growJS.current.shaped = true;
      growJS.current.resting = false;
      growShape.value = {
        from: src.rect,
        fromRadius: popGrowFromRadius(src.fab, src.rect.width, src.radius),
        to,
        toRadiusTop: radiusTop,
        toRadiusBottom: radiusFoot,
        // 0: the whole box, border and all, is scaled by the width ratio (a border here made it narrower than the +).
        border: 0,
        fab: src.fab,
      };
      // Hidden a frame after the box's first frame: hidden at once, the card under it showed through for a
      // frame before the box was drawn (phone frames, PR 867).
      if (src.shown) src.shown.value = withDelay(GROW_SWAP_MS, withTiming(0, { duration: 0 }));
      else src.hide(true);
      growFab.value = src.fab ? 1 : 0;
      measureBadge();
      growActive.value = 1;
      growP.value = 0;
      growClosing.value = 0;
      growFade.value = 1;
      growP.value = withSpring(1, GROW_OPEN, (finished) => {
        if (!finished) return;
        growActive.value = 0;
        runOnJS(setGrowResting)(true);
      });
    },
    [growShape, growP, growActive, growClosing, growFade, growFab, measureBadge, setGrowResting, radiusTop, radiusFoot]
  );
  const endGrow = React.useCallback(() => {
    growJS.current = { on: false, shaped: false, resting: false };
    growSource.current?.hide(false);
    growSource.current = null;
    setGrowClone(null);
  }, []);
  // Taken away while grown (its owner went, a row finished by sync): the page behind and the sticker are
  // put back, or the whole app stayed scaled down and the sticker stayed hidden.
  React.useEffect(
    () => () => {
      if (!growJS.current.on) return;
      popStageScale.value = 1;
      growSource.current?.hide(false);
    },
    []
  );
  // Closing from a row or a card: the sticker is shown again under the box as the close starts (the box
  // covers it all the way in), and once the box is within 24 pt of it the box fades out over it (closer, it held its empty body over the card for 220 to 340 ms: pr867o). The
  // mock's box carries the whole card, so it looks like the card; ours carries only the head, and held an
  // empty body over the card until the spring stopped (phone frames pr867k, pr867n). Hiding the box at once
  // instead let the card stack under the card show for a frame when the sticker came back late (pr867l).
  useAnimatedReaction(
    () => {
      const shape = growOn.value && growActive.value && growClosing.value && !growFab.value ? growShape.value : null;
      if (!shape) return -1;
      const span = Math.max(
        Math.abs(shape.to.x - shape.from.x),
        Math.abs(shape.to.y - shape.from.y),
        Math.abs(shape.to.width - shape.from.width),
        Math.abs(shape.to.height - shape.from.height)
      );
      return Math.abs(growP.value) * span;
    },
    (off) => {
      if (off < 0 || growFade.value < 1) return;
      if (off < GROW_LANDED_PX) growFade.value = withTiming(0, { duration: GROW_FADE_MS, easing: Easing.linear });
    }
  );
  // The page behind follows the grow.
  useAnimatedReaction(
    () => (growOn.value && growShape.value ? popGrowFrame(growShape.value, growP.value).stageScale : 1),
    (scale, was) => {
      if (scale !== was) popStageScale.value = scale;
    }
  );

  // The open slide starts once the sheet has been laid out in its window:
  // started in the effect, most of its travel ran before the Modal's first
  // frame was on screen, and the sheet seemed to jump in.
  const slideInPending = React.useRef(false);
  const slideIn = React.useCallback(() => {
    slideInPending.current = false;
    translateY.value = withTiming(0, { duration: MOTION_SLOW_MS, easing: SWIFT_OUT });
    scrimOpacity.value = withTiming(1, { duration: MOTION_FAST_MS, easing: SWIFT_OUT });
  }, [translateY, scrimOpacity]);

  React.useEffect(() => {
    if (open) {
      gone.current = false;
      flyLifted.current = false;
      setVisible(true);
      // Pop: a sticker was tapped just now: the sheet grows out of it once it is laid out.
      const src = material.pop && !growJS.current.on ? takePopGrowSource() : null;
      if (src) {
        growSource.current = src;
        growJS.current = { on: true, shaped: false, resting: false };
        growColor.value = growFill(src.color);
        setGrowClone(src.clone);
        growShape.value = null;
        growOn.value = 1;
        growFade.value = 1;
        growActive.value = 1;
        growP.value = 0;
        translateY.value = 0;
        scrimOpacity.value = 0;
        slideInPending.current = false;
        // The sheet's first onLayout did not always come on the phone (a reopened Modal whose box is the
        // same as last time sends none), and the sheet then waited unseen. So it is also measured, frame by
        // frame, until it has a size; whichever comes first starts the grow.
        let tries = 0;
        const poll = () => {
          const g = growJS.current;
          if (!g.on || g.shaped || growSource.current !== src) return;
          sheetBox.current?.measureInWindow((x, y, width, height) => {
            const now = growJS.current;
            if (!now.on || now.shaped || growSource.current !== src) return;
            if (height > 0) {
              // The sheet rests on the window's foot. Its measured top can still carry the slide's
              // translate from an earlier close (it came out below the screen on the phone), so the top is
              // taken from its height, which no translate changes.
              const top = Math.max(0, windowH - floatFoot - height);
              startGrow({ x: floatX, y: top, width, height });
            }
          });
          // It stops itself once the grow started, the sheet closed or another source took over.
          if (++tries < 90) requestAnimationFrame(poll);
          else if (growJS.current.on && !growJS.current.shaped && growSource.current === src) {
            // Never got a size: no grow, the sheet slides up as usual instead of waiting unseen.
            growOn.value = 0;
            popStageScale.value = 1;
            endGrow();
            translateY.value = offscreenFallback;
            slideIn();
          }
        };
        requestAnimationFrame(poll);
        return;
      }
      if (growJS.current.on) {
        // Reopened while it shrank back: it grows again from where it is.
        growClosing.value = 0;
        growFade.value = 1;
        growP.value = withSpring(1, GROW_OPEN, (finished) => {
          if (!finished) return;
          growActive.value = 0;
          runOnJS(setGrowResting)(true);
        });
        return;
      }
      // Reopened while closing: it is laid out already.
      if (sheetHeight.value > 0) {
        slideIn();
        return;
      }
      slideInPending.current = true;
      // No layout comes (a sheet with no size): slide anyway.
      const fallback = setTimeout(() => {
        if (slideInPending.current) slideIn();
      }, MOTION_SLOW_MS);
      return () => clearTimeout(fallback);
    } else if (growJS.current.on && growJS.current.shaped && !flyLifted.current) {
      // It shrinks back into the sticker, with the speed of the flick that closed it.
      slideInPending.current = false;
      growJS.current.resting = false;
      const sourceShown = growSource.current?.shown;
      const v0 = growV0.value;
      growV0.value = 0;
      if (sourceShown && !growSource.current?.fab) sourceShown.value = 1;
      growClosing.value = 1;
      growActive.value = 1;
      growP.value = withSpring(0, { ...GROW_CLOSE, velocity: v0 }, (finished) => {
        if (!finished) return;
        growClosing.value = 0;
        // Off the screen before it is drawn as the plain sheet again: the Modal goes a frame or more later,
        // and the sheet at rest flashed back up in between (phone frames, PR 867).
        translateY.value = windowH;
        // The sticker shows first and the box over it goes a frame later: in the same frame, the card stack
        // under the card showed through for one frame on the phone.
        if (sourceShown) sourceShown.value = 1;
        growOn.value = withDelay(GROW_SWAP_MS, withTiming(0, { duration: 0 }));
        growActive.value = withDelay(GROW_SWAP_MS, withTiming(0, { duration: 0 }));
        popStageScale.value = 1;
        runOnJS(endGrow)();
        runOnJS(hide)();
      });
    } else {
      slideInPending.current = false;
      // After a slap the sheet is already a whole window down: never bring it back up to slide it away again.
      // A floating sheet's foot sits above the window's: it goes that much further, drop and all.
      const offscreen = Math.max((sheetHeight.value || offscreenFallback) + floatFoot + (float ? POP_SHEET_FLOAT.drop.y : 0), translateY.value);
      if (growJS.current.on) {
        // Closed before it was laid out, or after a slap took it away: nothing to shrink back. Off the
        // screen first, so dropping the grow does not draw the sheet at rest for a frame.
        if (!flyLifted.current) translateY.value = offscreen;
        growOn.value = 0;
        growActive.value = 0;
        popStageScale.value = 1;
        endGrow();
      }
      translateY.value = withTiming(offscreen, { duration: MOTION_EXIT_MS, easing: EASE_IN }, (finished) => {
        if (finished) runOnJS(hide)();
      });
      scrimOpacity.value = withTiming(0, { duration: MOTION_FAST_MS, easing: EASE_IN });
    }
    // material.pop is read once as the sheet opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, translateY, scrimOpacity, sheetHeight, hide, offscreenFallback, slideIn, growOn, growP, growShape, growV0, endGrow, setGrowResting]);

  // The caller's onOpenChange is often a fresh closure: the gesture closes
  // through the latest one, so it is built once per sheet, not per render.
  const closeLatest = useLatestCallback(close);
  const panGesture = React.useMemo(
    () =>
      Gesture.Pan()
        // HOUP-275: publishes this gesture through `dismissGestureRef` so a
        // nested pan (a date/time wheel, a drag-number-field) can declare
        // `.blocksExternalGesture(ref)` and make THIS gesture wait for theirs to
        // fail, instead of racing on activation thresholds.
        .withRef(dismissGestureRef)
        // Downward-only activation, yields horizontal drags to swipeable rows /
        // horizontal scrollers inside the sheet (mirrors SwipeActions' own
        // axis-opposite guard so RNGH arbitration hands off cleanly).
        .activeOffsetY(12)
        .failOffsetX([-16, 16])
        // Lets the sheet's own scroller keep receiving touches — the scrollOffset
        // gate below decides whether THIS gesture actually moves the sheet.
        .simultaneousWithExternalGesture(nativeGesture)
        .onStart(() => {
          'worklet';
          growP0.value = growP.value;
          if (growOn.value && growShape.value) growActive.value = 1;
          crossedDismiss.value = false;
          dragBaseline.value = 0;
          wasGated.value = true;
        })
        .onUpdate((event) => {
          'worklet';
          if (scrollOffset.value > 1) {
            // Scrolled below top: let the scroller handle it, don't move the sheet.
            wasGated.value = true;
            return;
          }
          if (wasGated.value) {
            // First frame at-top: baseline the already-accumulated translationY so
            // the sheet starts following from the finger's *current* position
            // instead of snapping down by however far the drag has travelled so far.
            dragBaseline.value = event.translationY;
            wasGated.value = false;
          }
          const displacement = event.translationY - dragBaseline.value;
          const shape = growOn.value && growActive.value ? growShape.value : null;
          if (shape) {
            // A grown sheet shrinks back toward its sticker under the finger (a drag up stretches it a little).
            growP.value = popGrowDrag(growP0.value, displacement, popGrowSpan(shape.from, shape.to));
            return;
          }
          if (displacement <= 0) return;
          translateY.value = displacement;
          const past = sheetHeight.value > 0 && displacement > sheetHeight.value * DISMISS_FRACTION;
          if (past !== crossedDismiss.value) {
            crossedDismiss.value = past;
            if (past) runOnJS(fireTick)();
          }
        })
        .onEnd((event) => {
          'worklet';
          if (scrollOffset.value > 1) {
            // Released while still scrolled below top — this gesture never moved
            // the sheet; a fast fling here is a scroll fling, not a dismiss.
            // A grown sheet at rest goes back to being drawn as itself (onStart marked it moving).
            if (growOn.value && growShape.value) {
              // A grown sheet goes back to full size (a drag can have shrunk or stretched it before the list took
              // over), then is drawn as itself again (onStart marked it moving).
              growP.value = withSpring(1, GROW_OPEN, (finished) => {
                if (finished) growActive.value = 0;
              });
            } else translateY.value = withTiming(0, { duration: MOTION_BASE_MS, easing: SWIFT_OUT });
            return;
          }
          const shape = growOn.value && growActive.value ? growShape.value : null;
          if (shape) {
            const let_ = popGrowRelease(growP.value, event.velocityY, popGrowSpan(shape.from, shape.to));
            if (let_.close) {
              growV0.value = let_.v0;
              runOnJS(closeLatest)();
            } else {
              growClosing.value = 0;
              growFade.value = 1;
              growP.value = withSpring(1, { ...GROW_OPEN, velocity: let_.v0 }, (finished) => {
                if (finished) growActive.value = 0;
              });
            }
            return;
          }
          const pastThreshold = sheetHeight.value > 0 && translateY.value > sheetHeight.value * DISMISS_FRACTION;
          if (pastThreshold || event.velocityY > DISMISS_VELOCITY) {
            runOnJS(closeLatest)();
          } else {
            translateY.value = withTiming(0, { duration: MOTION_BASE_MS, easing: SWIFT_OUT });
          }
        }),
    // Shared values and the ref are stable: listed for the reader.
    [crossedDismiss, dragBaseline, growActive, growClosing, growFade, growOn, growP, growP0, growShape, growV0, scrollOffset, sheetHeight, translateY, wasGated, nativeGesture, fireTick, closeLatest]
  );

  // Keep `restingHeight` pinned to the last measured height while the
  // keyboard is closed; stop updating (freeze it) the moment it opens, so it
  // captures this caller's actual resting size, not a mid-shrink one.
  useAnimatedReaction(
    () => keyboardOffset.value,
    (offset) => {
      if (offset === 0) restingHeight.value = sheetHeight.value;
    }
  );

  // HOUP-244: float above the keyboard (offset subtracted from translateY,
  // same axis the drag gesture already animates) and shrink to match. The
  // shrink is a ceiling, not a subtraction: the smaller of the caller's own
  // measured resting height (falls back to the 88% default before the first
  // layout) and the space actually left above the keyboard, so a short sheet
  // keeps its natural height and just floats up, and only a tall one shrinks.
  //
  // The cap lives on an inner wrapper and always returns a maxHeight:
  // Reanimated leaves a key on the native view when a later frame stops
  // returning it, so toggling `maxHeight` on and off with the keyboard (the
  // earlier shape, on this outer view) stranded the keyboard-open cap after
  // the keyboard closed: the sheet stayed short, its footer clipped and its
  // body unscrollable. At rest the cap is the whole window, a no-op under
  // the caller's own `max-h-*` className on the outer view.
  const sheetStyle = useAnimatedStyle(() => {
    const shape = growOn.value ? growShape.value : null;
    if (!growOn.value || (shape && !growActive.value)) {
      // Keys an earlier grow set are put back to the sheet's own.
      return {
        opacity: 1,
        backgroundColor: sheetFill,
        borderTopLeftRadius: radiusTop,
        borderTopRightRadius: radiusTop,
        borderBottomLeftRadius: radiusFoot,
        borderBottomRightRadius: radiusFoot,
        transformOrigin: 'left top',
        transform: [{ translateX: 0 }, { translateY: translateY.value - keyboardOffset.value }, { scale: 1 }],
      };
    }
    // Waiting for its first layout: drawn, but not seen, and with no transform left from a slide, so its
    // measured box is its box at rest.
    if (!shape) return { opacity: 0, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] };
    const f = popGrowFrame(shape, growP.value);
    const s = f.insideScale;
    // The sheet is laid out on the window's foot (a floating one that far above it), clipped to this height:
    // its top is there.
    const clipped = f.height / s;
    const top = windowH - floatFoot - clipped;
    return {
      opacity: f.boxOpacity * growFade.value,
      backgroundColor: growColor.value ? interpolateColor(f.sourceColour, [0, 1], [sheetFill, growColor.value]) : sheetFill,
      borderTopLeftRadius: f.radiusTop / s,
      borderTopRightRadius: f.radiusTop / s,
      borderBottomLeftRadius: f.radiusBottom / s,
      borderBottomRightRadius: f.radiusBottom / s,
      transformOrigin: 'left top',
      transform: [{ translateX: f.x - floatX }, { translateY: f.y - top - keyboardOffset.value }, { scale: s }],
    };
  });
  const innerR = float ? POP_SHEET_FLOAT.radius - POP_SHEET_FLOAT.border : 0;
  const growInsideStyle = useAnimatedStyle(() => {
    const shape = growOn.value && growActive.value ? growShape.value : null;
    if (!shape) return { opacity: 1, borderTopLeftRadius: innerR, borderTopRightRadius: innerR, borderBottomLeftRadius: innerR, borderBottomRightRadius: innerR };
    const f = popGrowFrame(shape, growP.value);
    // The clip follows the box's corners as it grows (in the insides' own scale).
    const t = float ? Math.max(0, f.radiusTop / f.insideScale - POP_SHEET_FLOAT.border) : 0;
    const b = float ? Math.max(0, f.radiusBottom / f.insideScale - POP_SHEET_FLOAT.border) : 0;
    return { opacity: f.insideOpacity, borderTopLeftRadius: t, borderTopRightRadius: t, borderBottomLeftRadius: b, borderBottomRightRadius: b };
  });
  const growCloneStyle = useAnimatedStyle(() => {
    const shape = growOn.value && growActive.value ? growShape.value : null;
    if (!shape) return { opacity: 0 };
    const f = popGrowFrame(shape, growP.value);
    return { opacity: f.cloneOpacity, transformOrigin: 'left top', transform: [{ scale: f.cloneScale / f.insideScale }] };
  });
  // The roof +'s copy, in the window: from the + to the badge as the sheet grows, and back as it closes.
  const ghostStyle = useAnimatedStyle(() => {
    const shape = growOn.value && growActive.value && growFab.value ? growShape.value : null;
    const b = badgeAt.value;
    if (!shape || !b) return { opacity: 0, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] };
    const g = popGrowGhost(shape.from, { x: shape.to.x + b.x, y: shape.to.y + b.y, width: b.width, height: b.height }, growP.value);
    return { opacity: 1, transformOrigin: 'left top', transform: [{ translateX: g.x }, { translateY: g.y }, { scale: g.scale }] };
  });
  const keyboardCapStyle = useAnimatedStyle(() => {
    const shape = growOn.value && growActive.value ? growShape.value : null;
    if (shape) {
      // Grown out of a sticker: clipped to the grow's height.
      const f = popGrowFrame(shape, growP.value);
      // The outer box adds its border above and below the clipped insides: the clip leaves room for it.
      return { maxHeight: Math.min(windowHeight, Math.max(0, f.height / f.insideScale - edgeY)) };
    }
    const offset = keyboardOffset.value;
    if (offset === 0) return { maxHeight: windowHeight };
    const restingCap = !keyboardGrows && restingHeight.value > 0 ? restingHeight.value : windowHeight * MAX_HEIGHT_FRACTION;
    // A floating sheet sits that far above the keyboard too: its top stays under the status bar.
    return { maxHeight: Math.min(restingCap, windowHeight - offset - insets.top - floatFoot - edgeY - (float ? POP_SHEET_FLOAT.inset : 0)) };
  });
  const backdropStyle = useAnimatedStyle(() => {
    // At rest too: the grow set the plain scrim to 0, so a resting grown sheet keeps the grow's scrim.
    const shape = growOn.value ? growShape.value : null;
    return { opacity: shape ? popGrowFrame(shape, growP.value).scrim : scrimOpacity.value };
  });

  return (
    <Modal
      transparent
      visible={visible}
      animationType="none"
      onRequestClose={close}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <GestureHandlerRootView
        style={
          frame.height > 0
            ? { position: 'absolute', left: 0, top: 0, width: frame.width, height: frame.height }
            : { flex: 1 }
        }
      >
        <AnimatedPressable
          accessibilityLabel="Close"
          onPress={onBackdropPress ?? close}
          style={backdropStyle}
          className={cn('absolute inset-0 bg-black/10', overlayClassName)}
        />
        <GestureDetector gesture={panGesture}>
          <Animated.View
            ref={sheetBox as React.MutableRefObject<Animated.View | null>}
            onLayout={(event) => {
              const { x, y, width, height } = event.nativeEvent.layout;
              // Grown out of a sticker: the first layout is the sheet at rest, the box it grows to.
              const g = growJS.current;
              if (growSource.current && g.on && !g.shaped && height > 0) startGrow({ x, y, width, height });
              // While the grow moves the sheet is clipped: that layout is not its own.
              if (g.on && !g.resting) return;
              // Resting open, the sheet changed size: a drag shrinks it back from its new box.
              const shape = growShape.value;
              if (g.on && shape && height > 0) growShape.value = { ...shape, to: { x, y, width, height } };
              sheetHeight.value = event.nativeEvent.layout.height;
              // Its first frame is drawn below the screen; the slide starts from there.
              if (slideInPending.current && event.nativeEvent.layout.height > 0) {
                requestAnimationFrame(() => {
                  if (slideInPending.current) slideIn();
                });
              }
            }}
            style={[
              sheetStyle,
              { backgroundColor: material.glassBg, borderTopColor: material.glassBorder, boxShadow: material.cardShadow },
              // Pop (audit pick sheets A): one sheet anatomy with a 3px ink
              // top edge. Its ground is the page's soft tint by day and the
              // night ground in Vapor (sheets pick D, Dec 6), so the white or
              // panel list groups inside sit on colour instead of vanishing.
              material.pop
                ? { backgroundColor: material.scheme === 'dark' ? VAPOR.ground : popPage.tints.ground, borderTopWidth: 3, borderTopColor: material.scheme === 'dark' ? VAPOR.ink : POP_INK, boxShadow: 'none' }
                : null,
              // Pop's floating Add sheet (the mock's .ph-sheet.cap): an inset card with an ink border and a hard drop.
              float
                ? {
                    left: floatX,
                    right: floatX,
                    bottom: floatFoot,
                    maxHeight: Math.min(windowH * MAX_HEIGHT_FRACTION, windowH - floatFoot - insets.top - POP_SHEET_FLOAT.inset),
                    backgroundColor: sheetFill,
                    borderWidth: POP_SHEET_FLOAT.border,
                    borderTopWidth: POP_SHEET_FLOAT.border,
                    borderColor: material.scheme === 'dark' ? VAPOR.ink : POP_INK,
                    borderTopColor: material.scheme === 'dark' ? VAPOR.ink : POP_INK,
                    boxShadow: `${POP_SHEET_FLOAT.drop.x}px ${POP_SHEET_FLOAT.drop.y}px 0 ${material.scheme === 'dark' ? POP_SHEET_FLOAT.night.drop : POP_INK}`,
                  }
                : null,
              style,
            ]}
            className={cn('absolute inset-x-0 bottom-0 max-h-[88%] rounded-t-2xl border-t', className)}
            {...props}
          >
            <Animated.View
              style={[
                { flexShrink: 1 },
                material.pop ? { overflow: 'hidden' } : null,
                // The floating card clips its insides to its own round corners (a head panel ran square over them).
                keyboardCapStyle,
                growInsideStyle,
              ]}
            >
              {/* The floating Add sheet has no grabber in the mock (its head is the handle). */}
              {showHandle && !float && (
                <View className={cn('items-center py-3', handleClassName)}>
                  <View
                    className={cn('h-1.5 w-12 rounded-full bg-foreground/20', handleIndicatorClassName)}
                    // Pop: the grabber is a small sticker.
                    style={material.pop ? { height: 9, width: 44, borderWidth: 2, borderColor: material.scheme === 'dark' ? VAPOR.sub : POP_INK, backgroundColor: material.scheme === 'dark' ? VAPOR.cyan : '#FFFFFF' } : undefined}
                  />
                </View>
              )}
              <View style={{ flexShrink: 1, paddingBottom: float ? 0 : insets.bottom }}>
                {/* A sheet is not one of its page's stickers: nothing in it sweeps or lands with the page. */}
                <PopSweepContext.Provider value={null}>
                  <BottomSheetContext.Provider value={bottomSheetContext}>
                    <PopGrowContext.Provider value={growState}>{children}</PopGrowContext.Provider>
                  </BottomSheetContext.Provider>
                </PopSweepContext.Provider>
              </View>
            </Animated.View>
            {/* A copy of the tapped sticker, on top of the growing sheet, fading out as it grows (the mock's clone). */}
            {growClone && !growSource.current?.fab ? (
              <Animated.View
                pointerEvents="none"
                style={[
                  { position: 'absolute', left: 0, top: 0, width: growSource.current?.rect.width, height: growSource.current?.rect.height },
                  growCloneStyle,
                ]}
              >
                {growClone}
              </Animated.View>
            ) : null}
          </Animated.View>
        </GestureDetector>
        {/* Round 2 "roof": the + button's copy flies into the badge (the mock's ghost), over the sheet. */}
        {growClone && growSource.current?.fab ? (
          <Animated.View
            pointerEvents="none"
            style={[
              { position: 'absolute', left: growSource.current.rect.x, top: growSource.current.rect.y, width: growSource.current.rect.width, height: growSource.current.rect.height },
              ghostStyle,
            ]}
          >
            {growClone}
          </Animated.View>
        ) : null}
        {material.pop && <PopFlyHost onBusy={onFly} onLift={onFlyLift} />}
      </GestureHandlerRootView>
    </Modal>
  );
}
