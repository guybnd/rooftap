// Opens a list at one item (Guy, Dec 6): a route with `?focus=<id>` (core
// focusLink, used by the Assistant's change rows) scrolls the screen to that
// row and flashes it once. A screen reads the id with useFocusId, wraps its
// scroller in <FocusScroll> (a ScrollView ref) and each row in <FocusTarget>.
// A FlashList screen scrolls to the row's index itself, since a row far down
// isn't mounted to measure; its FocusTarget then only flashes.
// Web twin: apps/web/src/components/focus-flash.tsx.
import * as React from 'react';
import { View, type ScrollView } from 'react-native';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useLocalSearchParams } from 'expo-router';
import { MOTION_DURATIONS_MS, setFocusReveal } from '@homeup/core';
import { cn, useStillMotion } from '@homeup/ui';
import { useFoldedBarClearance } from './folded-bar';

/** How long the flash holds before its slow fade. */
const HOLD_MS = 1000;
/** A FlashList screen waits this long for its rows, then scrolls to the linked one... */
export const FOCUS_SCROLL_DELAY_MS = 300;
/** ...and its row starts the flash once that scroll has landed. */
export const FOCUS_SCROLL_MS = FOCUS_SCROLL_DELAY_MS + 450;

/**
 * The tint's opacity: full, a hold, then the slow fade (Hearth MO, opacity
 * only). `afterMs` starts it later, for a list that scrolls to the row after
 * it mounts. Reduced motion holds, then drops: timers, not Reanimated, since
 * Reanimated skips a whole animation, delay included, under Reduce Motion.
 */
function useFlash(focused: boolean, afterMs = 0) {
  const still = useStillMotion();
  const tint = useSharedValue(0);
  React.useEffect(() => {
    if (!focused) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    timers.push(
      setTimeout(() => {
        tint.value = 1;
        if (still) timers.push(setTimeout(() => (tint.value = 0), HOLD_MS));
        else tint.value = withDelay(HOLD_MS, withTiming(0, { duration: MOTION_DURATIONS_MS.slow, reduceMotion: ReduceMotion.Never }), ReduceMotion.Never);
      }, afterMs)
    );
    return () => timers.forEach(clearTimeout);
  }, [focused, still, tint, afterMs]);
  return useAnimatedStyle(() => ({ opacity: tint.value }));
}

/** The item id this screen was opened at (`?focus=<id>`), or null. */
export function useFocusId(): string | null {
  const { focus } = useLocalSearchParams<{ focus?: string }>();
  const id = typeof focus === 'string' && focus ? focus : null;
  // Capped list cards show every row while the link opens (core focus-reveal.ts); they keep them once shown.
  React.useEffect(() => {
    if (!id) return;
    setFocusReveal(id);
    const done = setTimeout(() => setFocusReveal(null), FOCUS_SCROLL_MS + 1000);
    return () => {
      clearTimeout(done);
      setFocusReveal(null);
    };
  }, [id]);
  return id;
}

const ScrollContext = React.createContext<React.RefObject<ScrollView | null> | null>(null);

/** Lets the FocusTargets inside scroll this ScrollView to themselves. */
export function FocusScroll({ scrollRef, children }: { scrollRef: React.RefObject<ScrollView | null>; children: React.ReactNode }) {
  return <ScrollContext.Provider value={scrollRef}>{children}</ScrollContext.Provider>;
}

/**
 * One row that a link can open at: when `focused`, it scrolls into view (in a
 * FocusScroll) once it has laid out, and a tint over it fades out. The tint
 * never takes touches. `className` rounds the tint to the row's corners.
 */
export function FocusTarget({
  focused,
  afterMs = 0,
  className,
  children,
}: {
  focused: boolean;
  /** Start the flash this much later: a FlashList screen scrolls to the row after it mounts. */
  afterMs?: number;
  className?: string;
  children: React.ReactNode;
}) {
  // A row that isn't the linked one mounts nothing of its own: the flash's
  // shared value and animated style live in FocusedTarget (HOUP-966, one per
  // row on a list's first mount).
  if (!focused) return <>{children}</>;
  return (
    <FocusedTarget afterMs={afterMs} className={className}>
      {children}
    </FocusedTarget>
  );
}

function FocusedTarget({ afterMs, className, children }: { afterMs: number; className?: string; children: React.ReactNode }) {
  const scrollRef = React.useContext(ScrollContext);
  const ref = React.useRef<View>(null);
  const still = useStillMotion();
  // Room above the row, and never less than the page's slim bar needs.
  const room = Math.max(96, useFoldedBarClearance());
  const done = React.useRef(false);
  const style = useFlash(true, afterMs);
  const onLayout = () => {
    if (done.current || !scrollRef?.current || !ref.current) return;
    done.current = true;
    const inner = (scrollRef.current as unknown as { getInnerViewRef?: () => unknown }).getInnerViewRef?.();
    if (!inner) return;
    ref.current.measureLayout(
      inner as never,
      (_x, y) => scrollRef.current?.scrollTo({ y: Math.max(0, y - room), animated: !still }),
      () => {}
    );
  };
  return (
    <View ref={ref} onLayout={onLayout} collapsable={false}>
      {children}
      <Animated.View pointerEvents="none" className={cn('absolute inset-0 bg-primary/20', className)} style={style} />
    </View>
  );
}

/**
 * Only the fading tint, for a block that is absolutely placed (a calendar
 * event): put it inside the block, which scrolls itself into view.
 */
export function FocusTint({ focused, afterMs = 0, className }: { focused: boolean; afterMs?: number; className?: string }) {
  const style = useFlash(focused, afterMs);
  if (!focused) return null;
  return <Animated.View pointerEvents="none" className={cn('absolute inset-0 bg-primary/30', className)} style={style} />;
}
