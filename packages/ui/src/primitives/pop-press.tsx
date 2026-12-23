// Pop press (Hearth §8.2, Guy's picks of 2026-12-07): a sticker with a hard
// shadow sinks onto it while pressed and springs back up, straight, on the
// press springs in core `pop-motion.ts`.
//
// A box shadow can't stay put while its box moves, and an animated one loses
// its hard edge on Android (Reanimated blurs it by at least 1px). So a
// sticker that sinks draws its shadow on a layer of its own, the drop: a
// see-through box where the sticker rests, with the same static `boxShadow`.
// Only transforms move. At rest the sticker is drawn exactly as before.
// Two ways to get there:
//
// - `PopPressable`: a Pressable whose style carries a hard `boxShadow`. It
//   keeps its own box (size, margins, classes), paints nothing itself, and
//   draws the drop and the face as two layers inside. The box slides onto
//   the drop, which slides back by the same amount and so stays put.
// - `PopSinkBox`: a box that is wrapped. The wrapper keeps the place, the
//   drop sits under the face and the face moves. For stickers that clip
//   their content (a Home row, the Now card) and for a sticker whose press
//   comes from something inside it: the box offers its press through
//   `PopPressContext`, and a `ListItem` inside drives it.
//
// Guy's rule: a sticker in a page that scrolls sinks only once the finger
// has rested on it (`POP_PRESS.restMs`); a pull, flick or scroll never
// presses it, and a quick tap dips as the finger leaves. React Native's
// `unstable_pressDelay` gives a Pressable exactly that. Gestures drive the
// same press through the worklets below.
import * as React from 'react';
import { Pressable, View, type GestureResponderEvent, type PressableProps, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  runOnJS,
  runOnUI,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { POP_PRESS, springPhysics } from '@homeup/core';
import { flattenKeeping, splitBox, splitSticker } from '../lib/pop-drop';
import { boxDrop } from '../lib/ink-line';
import { notePopGrowSource, type PopGrowSource } from './pop-grow-source';
import { useStillMotion, useThemeMaterial } from '../theme/theme-provider';
import { useTouchLayer } from './touch-layer';
import { useOnce } from '../lib/row-kit';

const DOWN = springPhysics(POP_PRESS.down);
const UP = springPhysics(POP_PRESS.up);
const LET_GO = springPhysics(POP_PRESS.letGo);
const TAP_UP = springPhysics(POP_PRESS.tap.up);
const TAP_DEPTH = POP_PRESS.tap.depth;
const TAP_IN_MS = POP_PRESS.tap.inMs;
const REST_MS = POP_PRESS.restMs;

/** One sticker's press. */
export interface PopPress {
  /** 0 at rest, 1 flat on the shadow, a little under 0 while it springs back. */
  sink: SharedValue<number>;
  /** 1 once a pull has taken the sticker, so the release that follows does not bounce. */
  pulled: SharedValue<number>;
  /** For a Pressable's onPressIn. */
  pressIn: () => void;
  /** For a Pressable's onPressOut. */
  pressOut: () => void;
  /** For a Pressable's onTouchCancel: a scroll or a swipe took the touch. */
  letGo: () => void;
  /**
   * Set by the sticker this press sinks (PopSinkBox): where it is and what it
   * shows, so a sheet its tap opens can grow out of it (round 2 "open").
   */
  grow?: () => PopGrowSource | null;
}

// ── Worklets, for a gesture that drives a press itself ──────────────────────

/** The finger is down on a sticker that sinks at once (the tab bar, the roof button). */
export function popPressDown(sink: SharedValue<number>, pulled: SharedValue<number>): void {
  'worklet';
  pulled.value = 0;
  sink.value = withSpring(1, DOWN);
}

/** The finger is down on a sticker in a page that scrolls: it sinks once the finger has rested. */
export function popPressRest(sink: SharedValue<number>, pulled: SharedValue<number>): void {
  'worklet';
  pulled.value = 0;
  // The wait is the rule, not motion: it stays under reduced motion, where the sink itself is a step.
  sink.value = withDelay(REST_MS, withSpring(1, DOWN), ReduceMotion.Never);
}

/** The press is over: back up with a bounce, or without one if a pull took the sticker. */
export function popPressUp(sink: SharedValue<number>, pulled: SharedValue<number>): void {
  'worklet';
  sink.value = withSpring(0, pulled.value ? LET_GO : UP);
  pulled.value = 0;
}

/** A pull, flick or scroll took the sticker: it lets go at once, with no bounce. */
export function popPressLetGo(sink: SharedValue<number>, pulled: SharedValue<number>): void {
  'worklet';
  pulled.value = 1;
  // Not pressed yet: this also stops a sink that was still waiting for the finger to rest.
  sink.value = sink.value > 0 ? withSpring(0, LET_GO) : 0;
}

/** A tap too quick to press: the dip comes as the finger leaves. */
export function popPressTap(sink: SharedValue<number>): void {
  'worklet';
  sink.value = withSequence(withTiming(TAP_DEPTH, { duration: TAP_IN_MS, easing: Easing.out(Easing.quad) }), withSpring(0, TAP_UP));
}

/** Something lands on the sticker (a stamp, a card): it is knocked `depth` of the way onto its drop and springs back. */
export function popPressThud(sink: SharedValue<number>, depth: number): void {
  'worklet';
  sink.value = withSequence(withTiming(depth, { duration: TAP_IN_MS, easing: Easing.out(Easing.quad) }), withSpring(0, TAP_UP));
}

/** A gesture's end: `tapped` when it was a tap, false when something else took the touch. */
export function popPressEnd(sink: SharedValue<number>, pulled: SharedValue<number>, tapped: boolean): void {
  'worklet';
  if (!tapped) popPressLetGo(sink, pulled);
  else if (sink.value < TAP_DEPTH) popPressTap(sink);
  else popPressUp(sink, pulled);
}

/** Marker sketch (theme kit press 'snap'): the sticker is on its drop at once, and off it at once. */
function popPressSnap(sink: SharedValue<number>, pulled: SharedValue<number>, down: boolean): void {
  'worklet';
  pulled.value = 0;
  sink.value = down ? 1 : 0;
}

/** A press for one sticker. Stable for the component's life. `snap`: no spring (theme kit press 'snap'). */
export function usePopPress(snap = false): PopPress {
  const sink = useSharedValue(0);
  const pulled = useSharedValue(0);
  return React.useMemo((): PopPress => {
    if (snap) {
      return {
        sink,
        pulled,
        pressIn: () => {
          notePopGrowSource(null);
          runOnUI(popPressSnap)(sink, pulled, true);
        },
        pressOut: () => runOnUI(popPressSnap)(sink, pulled, false),
        letGo: () => runOnUI(popPressSnap)(sink, pulled, false),
      };
    }
    return {
      sink,
      pulled,
      pressIn: () => {
        // A new press: an older sticker's grow note is no longer what the next sheet comes from.
        notePopGrowSource(null);
        runOnUI(popPressDown)(sink, pulled);
      },
      pressOut: () => runOnUI(popPressUp)(sink, pulled),
      letGo: () => runOnUI(popPressLetGo)(sink, pulled),
    };
  }, [sink, pulled, snap]);
}

/**
 * The press of the sticker around a row: a `ListItem` inside drives it, so
 * pressing the row sinks the whole sticker. Null outside a sticker that sinks.
 */
export const PopPressContext = React.createContext<PopPress | null>(null);

export function usePopPressScope(): PopPress | null {
  return React.useContext(PopPressContext);
}

/**
 * The slide onto the drop: `dx` by `dy` at a full press.
 *
 * The sticker springs back up a little past its rest (`sink` under 0). A
 * line of the page then showed between the sticker and its drop until the
 * spring settled (Guy, Dec 7 2026: "the shadow should be extended"). Moving
 * the drop with the sticker did not cure it on a phone: two layers that sit
 * a part of a pixel off the grid each blend with the page, and the seam
 * between them stays light. So the shadow is extended under the sticker for
 * that part of the move (`useUnderStyle`): a filled box in the drop's colour
 * where the whole shadow would be.
 *   'face'  the sticker itself, all the way.
 *   'held'  a drop inside a box that moves: slid back while pressed so it
 *           stands still, and left alone past rest so it goes with the box.
 */
function useSinkStyle(sink: SharedValue<number> | null, dx: number, dy: number, part: 'face' | 'held' = 'face') {
  return useAnimatedStyle(() => {
    const p = sink ? sink.value : 0;
    const k = part === 'face' ? p : -Math.max(p, 0);
    return { transform: [{ translateX: dx * k }, { translateY: dy * k }] };
  }, [sink, dx, dy, part]);
}

/**
 * The shadow under the sticker: shown only while the sticker is past its
 * rest. At rest and while pressed the drop stays a see-through box, so
 * nothing lies under the face to show through it while a page fades.
 */
function useUnderStyle(sink: SharedValue<number> | null) {
  return useAnimatedStyle(() => ({ opacity: sink && sink.value < 0 ? 1 : 0 }), [sink]);
}

function UnderFill({ sink, style }: { sink: SharedValue<number>; style: StyleProp<ViewStyle> }) {
  useTouchLayer('press-under');
  const underStyle = useUnderStyle(sink);
  return <Animated.View pointerEvents="none" style={[style, underStyle]} />;
}

/**
 * The shadow under the sticker (`useUnderStyle`), mounted once the sticker is
 * first pressed (HOUP-1018): at rest it drew nothing but was still one native
 * view per sticker, and every row and chip is a sticker that most never touch.
 * It mounts as the sticker first leaves its rest, long before the bounce past
 * rest that shows it, and then stays. The slot stays in place, so nothing
 * after it remounts. `eager` mounts it at once: for a sticker whose press runs
 * only on the UI thread and whose tap keeps the JS thread busy (the Now card,
 * the capture button), where a mount sent from the press could land after the bounce.
 */
function PressUnder({ sink, style, eager = false }: { sink: SharedValue<number>; style: StyleProp<ViewStyle>; eager?: boolean }) {
  const [armed, setArmed] = React.useState(eager);
  return armed ? <UnderFill sink={sink} style={style} /> : <UnderArm sink={sink} onArm={setArmed} />;
}

/** Waits on the UI thread for the press to leave its rest, then mounts the shadow (PressUnder). */
function UnderArm({ sink, onArm }: { sink: SharedValue<number>; onArm: (armed: boolean) => void }) {
  useAnimatedReaction(
    () => sink.value !== 0,
    (moving, was) => {
      if (moving && was !== true) runOnJS(onArm)(true);
    },
    [sink, onArm],
  );
  return null;
}

const LAYER = { position: 'absolute' } as const;
const REST = { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 } as const;

// ── A box that is wrapped ───────────────────────────────────────────────────

export interface PopSinkBoxProps extends ViewProps {
  /** The press it follows. Null draws it at rest. */
  press: PopPress | null;
  /** How far it sinks when its style has no shadow (a flat night panel still gives under the finger). */
  travel?: { dx: number; dy: number };
  /** For the wrapper that keeps the sticker's place: margins, flex. Never `overflow: 'hidden'`, which would clip the drop. */
  wrapperStyle?: StyleProp<ViewStyle>;
  wrapperClassName?: string;
  className?: string;
  /**
   * What a sheet grown out of this sticker shows as its fading copy (round 2 "open"). Defaults to the
   * sticker's children. Give a plain copy when the children report their layout or hold gestures: the copy
   * is mounted again in the sheet, and the NOW card's copy reported its height to the card stack, which then
   * flashed the next card and drew the card blank after the sheet closed.
   */
  growClone?: React.ReactNode;
  /** The press runs only on the UI thread (a gesture's worklets): draw the shadow under the sticker from the start (PressUnder). */
  eagerUnder?: boolean;
}

/**
 * A Pop sticker that sinks onto its drop. `style` and `className` are the
 * sticker's own (outline, fill, corners, padding and its hard `boxShadow`);
 * the shadow is drawn as a layer under it. The tree is the same with or
 * without a press or a drop (wrapper, then face), so a sticker that gains or
 * loses either never remounts what is inside it.
 */
export function PopSinkBox({ press, travel, wrapperStyle, wrapperClassName, style, children, growClone, eagerUnder, ...props }: PopSinkBoxProps) {
  // Split again only when the style prop changes: a row keeps its style between draws.
  const { kept, drop, face, corners } = React.useMemo(() => {
    const flattened = flattenKeeping(style);
    return { kept: flattened.kept, ...splitBox(flattened.flat) };
  }, [style]);
  const dx = drop?.dx ?? travel?.dx ?? 0;
  const dy = drop?.dy ?? travel?.dy ?? 0;
  const sinkStyle = useSinkStyle(press ? press.sink : null, dx, dy);
  // Drawn only under a touch (PressUnder mounts on touch), so it is not kept between draws.
  const under = { position: 'absolute' as const, left: dx, top: dy, right: -dx, bottom: -dy };
  // Round 2 "open": a sheet this sticker's tap opens grows out of it, and the sticker is hidden while the sheet is out.
  // The face's ref and what a grow shows, in one hook for the row (HOUP-1036).
  const box = useOnce(() => ({ faceRef: { current: null as View | null }, latest: { current: { children: undefined as React.ReactNode, face: undefined as unknown, corners: undefined as unknown } } }));
  const faceRef = box.faceRef;
  const shown = useSharedValue(1);
  // With motion turned off, the sheet slides up as usual: nothing grows out of the sticker.
  const still = useStillMotion();
  const shownStyle = useAnimatedStyle(() => ({ opacity: shown.value }));
  const latest = box.latest;
  latest.current = { children: growClone ?? children, face, corners };
  React.useEffect(() => {
    if (!press) return;
    press.grow = () => {
      if (still) return null;
      let rect: PopGrowSource['rect'] | null = null;
      // Synchronous on the new architecture: it reads the laid-out tree.
      faceRef.current?.measureInWindow((x, y, width, height) => {
        rect = { x, y, width, height };
      });
      if (!rect) return null;
      const { children: shows, face: f, corners: c } = latest.current;
      const fill = (f as ViewStyle).backgroundColor;
      return {
        rect,
        radius: Number((c as ViewStyle).borderTopLeftRadius ?? (c as ViewStyle).borderRadius ?? 0),
        color: typeof fill === 'string' ? fill : null,
        clone: shows,
        fab: false,
        hide: (hidden: boolean) => {
          shown.value = hidden ? 0 : 1;
        },
        shown,
      };
    };
    return () => {
      press.grow = undefined;
    };
  }, [press, shown, still, faceRef, latest]);
  return (
    <Animated.View style={[wrapperStyle, shownStyle]} className={wrapperClassName}>
      {drop ? <View pointerEvents="none" style={[REST, boxDrop(drop, corners as ViewStyle)]} /> : null}
      {drop && press ? <PressUnder sink={press.sink} eager={eagerUnder} style={[under, corners as ViewStyle, { backgroundColor: drop.color }]} /> : null}
      <Animated.View ref={faceRef} style={[face as ViewStyle, ...(kept as ViewStyle[]), sinkStyle]} {...props}>
        {children}
      </Animated.View>
    </Animated.View>
  );
}

// ── A Pressable that keeps its own box ──────────────────────────────────────

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export interface PopPressableProps extends Omit<PressableProps, 'children'> {
  children?: React.ReactNode;
  /** Sinks at once: for a sticker that is not in a page that scrolls. */
  immediate?: boolean;
  /** A press owned elsewhere (a gesture also drives it). Its own by default. */
  press?: PopPress;
  /** The face's fill while sunk, for a sticker whose fill dims under the finger (Marker's main button). */
  pressedFill?: string;
}

/**
 * A Pressable for a Pop sticker: give it the sticker's style (outline, fill,
 * corners, hard `boxShadow`) and it sinks onto that shadow while pressed.
 * Off Pop it is a plain Pressable. On Pop it stays the same component whether
 * or not its style has a shadow just now (a disabled sticker has none), so
 * gaining or losing one never remounts it.
 */
export const PopPressable = React.forwardRef<View, PopPressableProps>(function PopPressable({ immediate, press, pressedFill, ...props }, ref) {
  const material = useThemeMaterial();
  // Only a theme whose kit press is 'sink' (Pop) sinks every sticker; the rest press as Hearth does.
  // Marker's 'snap' reaches only the parts that ask for it (Button, through StickerPressable).
  if (material.kit.press !== 'sink' || typeof props.style === 'function') return <Pressable ref={ref} {...props} />;
  return <StickerPressable ref={ref} immediate={immediate} press={press} pressedFill={pressedFill} {...props} />;
});

/** Same parts, one level deep (array items or object values by identity). */
function sameStyleShallow(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const bb = b as unknown[];
    return a.length === bb.length && a.every((v, i) => v === bb[i]);
  }
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => (a as Record<string, unknown>)[k] === (b as Record<string, unknown>)[k]);
}

/** The last style prop while a new one has the same parts (Pop batch 4). */
export function useSteadyStyle<T>(style: T): T {
  const kept = React.useRef(style);
  if (!sameStyleShallow(kept.current, style)) kept.current = style;
  return kept.current;
}

/** A cheap fingerprint of a style prop, so an equal style does not split again. */
function styleKey(style: unknown): string {
  const { flat, kept } = flattenKeeping(style);
  return `${kept.length}:${JSON.stringify(flat)}`;
}

/**
 * The sinking Pressable itself, with no theme gate: a part that has decided it
 * sinks (Button under Pop or Marker) uses it directly. Under a kit press of
 * 'snap' it sinks at once, with no spring and no press delay.
 */
export const StickerPressable = React.forwardRef<View, PopPressableProps>(function StickerPressable(
  { style, immediate, press: given, pressedFill, onPressIn, onPressOut, onTouchCancel, children, ...props },
  ref
) {
  const snap = useThemeMaterial().kit.press === 'snap';
  const own = usePopPress(snap);
  const press = given ?? own;
  // Fingerprinted again only when what the style says changes: a fresh array
  // of the same parts (a segment's [sticker, picked]) keeps the last one, so
  // no caller has to hold its style still for the sticker to skip the work.
  const steady = useSteadyStyle(style);
  const key = React.useMemo(() => styleKey(steady), [steady]);
  const split = React.useMemo(() => {
    const { flat, kept } = flattenKeeping(style);
    const parts = splitSticker(flat);
    // A sticker that clips would clip its own drop, and one with no hard shadow has nothing to sink onto: both stay as they are.
    if (!parts.drop || flat.overflow === 'hidden') return null;
    return { parts, kept, drop: parts.drop };
    // The style is a fresh array on most renders: split again only when what it says changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const dx = split ? split.drop.dx : 0;
  const dy = split ? split.drop.dy : 0;
  const sinkStyle = useSinkStyle(press.sink, dx, dy);
  const stay = useSinkStyle(press.sink, dx, dy, 'held');
  // The layers cover the box's outline too: a layer is placed from inside the outline, so it reaches out by its width.
  const reach = split ? -split.parts.outline : 0;
  const cover = React.useMemo(() => ({ left: reach, top: reach, right: reach, bottom: reach }), [reach]);
  const restFill = split ? (split.parts.face.backgroundColor as string | undefined) : undefined;
  // Only a sticker whose face dims under the finger (Marker's main button,
  // pressedFill) runs the two extra worklets; every Pop sticker keeps its face
  // and drop as plain styles (Pop batch 4).
  const snapFill = pressedFill && restFill ? pressedFill : undefined;
  const under = React.useMemo(() => ({ left: reach + dx, top: reach + dy, right: reach - dx, bottom: reach - dy }), [reach, dx, dy]);
  return (
    <AnimatedPressable
      ref={ref}
      // Marker's snap presses at the touch, as its buttons always did.
      unstable_pressDelay={immediate || snap ? 0 : REST_MS}
      onPressIn={(e: GestureResponderEvent) => {
        if (split) press.pressIn();
        onPressIn?.(e);
      }}
      onPressOut={(e: GestureResponderEvent) => {
        if (split) press.pressOut();
        onPressOut?.(e);
      }}
      onTouchCancel={(e: GestureResponderEvent) => {
        if (split) press.letGo();
        onTouchCancel?.(e);
      }}
      style={split ? [...(split.kept as ViewStyle[]), split.parts.box as ViewStyle, sinkStyle] : (style as StyleProp<ViewStyle>)}
      {...props}
    >
      {split ? (
        <>
          {/* The drop stays where it is while the box slides onto it. A disabled box fades, and Android fades each layer by
              itself: a drop that reaches in under the face would show through it, so there it is the cut-out shadow. */}
          <SnapLayer sink={press.sink} pressedFill={pressedFill} style={[LAYER, cover, boxDrop(split.drop, split.parts.corners as ViewStyle, reach, props.disabled ? null : undefined), stay]} />
          {/* Marker's snap never passes its rest: no bounce, nothing under the sticker to show. */}
          {snap ? null : <PressUnder sink={press.sink} style={[LAYER, under, split.parts.corners as ViewStyle, { backgroundColor: split.drop.color }]} />}
          <SnapLayer sink={press.sink} pressedFill={snapFill} restFill={restFill} style={[LAYER, cover, split.parts.face as ViewStyle]} />
        </>
      ) : null}
      {children}
    </AnimatedPressable>
  );
});

/**
 * A layer of a sinking sticker. With no pressedFill it is a plain view (its
 * motion, if any, rides in `style`). With one (Marker's main button) the face
 * swaps to the pressed fill and the drop goes while sunk: a see-through
 * pressed face would show the drop behind it as a dark strip along its foot.
 */
type LayerStyle = React.ComponentProps<typeof Animated.View>['style'];

function SnapLayer({ sink, pressedFill, restFill, style }: { sink: SharedValue<number>; pressedFill?: string; restFill?: string; style: LayerStyle }) {
  if (!pressedFill) return <Animated.View pointerEvents="none" style={style} />;
  return <SnapLayerLive sink={sink} pressedFill={pressedFill} restFill={restFill} style={style} />;
}

function SnapLayerLive({ sink, pressedFill, restFill, style }: { sink: SharedValue<number>; pressedFill: string; restFill?: string; style: LayerStyle }) {
  const live = useAnimatedStyle(
    () => (restFill ? { backgroundColor: sink.value > 0.5 ? pressedFill : restFill } : { opacity: sink.value > 0.5 ? 0 : 1 }),
    [pressedFill, restFill, sink]
  );
  return <Animated.View pointerEvents="none" style={[style, live]} />;
}
