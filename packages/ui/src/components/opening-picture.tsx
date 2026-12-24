// A picture that opens under a carried thing and swallows it (HOUP-1130,
// HOUP-1196, Guy's picks drag A and fly A of Dec 23 2026). A target is drawn as
// two halves, so its front can tip open and a sheet of paper can drop in
// between. The page passes the halves in (Documents: a folder's back and front).
// It is mounted only for a target that may take something: in the dock, and on
// the page while something is carried. `SheetOfPaper` is what a thing turns into
// on its way in, and `TargetLine` is what a target says it holds.
import * as React from 'react';
import { View } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedReaction, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { CARRY_FLIGHT, CARRY_HAND, CARRY_OPEN, CARRY_PIVOT, SHEET_PAPER, gulpAt, popSpring, springPhysics, type CarriedItem } from '@homeup/core';
import { carryStage, carryStore } from '../lib/carry-stage';
import { boxLine } from '../lib/ink-line';

const { useTargetState, useSession } = carryStore;
/** The store goes by the target, a place by where it is drawn: `p:<id>`. */
const targetIdOf = (place: string) => place.slice(2);
const OPEN = springPhysics(CARRY_OPEN.open);
const SHUT = springPhysics(CARRY_OPEN.shut);
const PAPER_CORNERS = { borderTopLeftRadius: 6, borderTopRightRadius: 7, borderBottomRightRadius: 5, borderBottomLeftRadius: 6 };
const FILL = { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 } as const;

/** A thing as a sheet of paper: its colour across the top, its picture under it. */
export function SheetOfPaper({ width, height, fill, line, children }: { width: number; height: number; fill: string; line: string; /** The picture, core `sheetIcon(width)` wide. */ children: React.ReactNode }) {
  return (
    <View style={{ width, height, backgroundColor: SHEET_PAPER, ...boxLine(2, line, PAPER_CORNERS), overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: '22%', backgroundColor: fill, borderBottomWidth: 2, borderBottomColor: line }} />
      <View style={{ marginTop: '18%' }}>
        {children}
      </View>
    </View>
  );
}

export interface OpeningPictureProps {
  /** This target's place: `p:<id>` on the page, `d:<id>` in the dock, `k:<id>` in a look inside. It opens wider on the page and in a look inside. */
  place: string;
  /** The picture's width and height. */
  size: number;
  height: number;
  /** What stays, and what tips open in front of the paper. */
  behind: React.ReactNode;
  front: React.ReactNode;
  /** Open whatever is over it (a look inside). */
  open?: boolean;
}

/** A target in two halves. It opens while its place is under the finger or takes the things. */
export function OpeningPicture({ place, size, height, behind, front, open: heldOpen = false }: OpeningPictureProps) {
  const [{ over, taking, gulp }] = React.useState(carryStage);
  const items = useSession()?.items;
  const grow = /^[pk]:/.test(place) ? CARRY_OPEN.growCard : 0;
  const open = useSharedValue(0);
  useAnimatedReaction(
    () => over.value === place || taking.value === place,
    (on, was) => {
      if (on !== (was ?? false)) open.value = withSpring(on ? 1 : 0, on ? OPEN : SHUT);
    },
    [place]
  );
  const wasHeld = React.useRef(false);
  React.useEffect(() => {
    if (heldOpen === wasHeld.current) return;
    wasHeld.current = heldOpen;
    open.value = withSpring(heldOpen ? 1 : 0, heldOpen ? OPEN : SHUT);
  }, [heldOpen, open]);
  const whole = useAnimatedStyle(() => {
    const k = 1 + grow * open.value;
    const g = taking.value === place ? gulpAt(gulp.value) : { x: 1, y: 1 };
    return { transform: [{ scaleX: k * g.x }, { scaleY: k * g.y }] };
  }, [grow, place]);
  const flap = useAnimatedStyle(() => {
    const o = Math.min(CARRY_OPEN.most, Math.max(CARRY_OPEN.least, open.value));
    return { transform: [{ perspective: size * 3 }, { rotateX: `${o * CARRY_OPEN.tiltDeg}deg` }, { scaleY: 1 - o * CARRY_OPEN.squash }] };
  }, [size]);
  return (
    <Animated.View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[{ width: size, height, transformOrigin: ['50%', height * CARRY_PIVOT.picture, 0] }, whole]}>
      {behind}
      {items?.slice(0, CARRY_HAND.shown).map((item, i) => <PaperInSlot key={item.key} index={i} item={item} place={place} size={size} height={height} />)}
      <Animated.View style={[FILL, { transformOrigin: ['50%', height * CARRY_PIVOT.front, 0] }, flap]}>
        {front}
      </Animated.View>
    </Animated.View>
  );
}

/** A thing's paper on its last bit of way, behind the target's front. */
function PaperInSlot({ index, item, place, size, height }: { index: number; item: CarriedItem; place: string; size: number; height: number }) {
  const [{ taking, drops }] = React.useState(carryStage);
  const h = height * 0.84;
  const style = useAnimatedStyle(() => {
    const p = taking.value === place ? (drops.value[index] ?? 0) : 0;
    const { dropFrom, dropTo } = CARRY_FLIGHT;
    return { opacity: p > 0 && p < 1 ? 1 : 0, transform: [{ translateY: ((dropFrom + (dropTo - dropFrom) * p * p) / 100) * h }] };
  }, [index, place, h]);
  return (
    <Animated.View style={[{ position: 'absolute', left: size * 0.21, top: height * 0.08 }, style]}>
      {item.sheet({ width: size * 0.58, height: h })}
    </Animated.View>
  );
}

/** A target's picture on the page: `moving` while something is near, the still drawing at rest. `shows` is what it says it holds, which waits while things are on their way in. */
export function TargetPicture<T>({ place, shows, children }: { place: string; shows: T; children: (moving: boolean, shows: T) => React.ReactNode }) {
  const state = useTargetState(targetIdOf(place));
  const was = React.useRef(shows);
  if (state !== 'taking') was.current = shows;
  return children(!!state, was.current);
}

const LINE_OUT_MS = 90;
const LINE_IN = springPhysics(popSpring(0.75, 0.55));

/** What a target holds. It waits while things fly in, then the new count rolls up. */
export function TargetLine({ place, line, children }: { place: string; line: string; children: (line: string) => React.ReactNode }) {
  const state = useTargetState(targetIdOf(place));
  const [shown, setShown] = React.useState(line);
  const waited = React.useRef(false);
  const rolling = React.useRef(false);
  const y = useSharedValue(0);
  const look = useSharedValue(1);
  if (state === 'taking') waited.current = true;
  // Nothing flew in: a new count just shows.
  if (!waited.current && !rolling.current && shown !== line) setShown(line);
  React.useEffect(() => {
    if (state === 'taking' || !waited.current) return;
    waited.current = false;
    if (shown === line) return;
    rolling.current = true;
    y.value = withTiming(-9, { duration: LINE_OUT_MS, easing: Easing.in(Easing.quad) });
    look.value = withTiming(0, { duration: LINE_OUT_MS }, () => {
      'worklet';
      runOnJS(setShown)(line);
    });
  }, [state, line, shown, y, look]);
  React.useEffect(() => {
    if (!rolling.current) return;
    rolling.current = false;
    y.value = 10;
    look.value = 1;
    y.value = withSpring(0, LINE_IN);
  }, [shown, y, look]);
  const style = useAnimatedStyle(() => ({ opacity: look.value, transform: [{ translateY: y.value }] }));
  // At rest it is just the line: no layer of its own.
  if (!state && !waited.current && !rolling.current && shown === line) return children(shown);
  return <Animated.View style={style}>{children(shown)}</Animated.View>;
}
