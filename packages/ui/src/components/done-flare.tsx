// The done moment under theme kit `done: 'flare'` (Graphite's round 3 pick
// "done B, green flare", mock moves.js HK.done B). Wrap a row's tick in
// DoneTick and the check inside it in DonePop: when the row is ticked, a flare
// of the done colour grows from the tick's centre and fades behind the tick
// and the row's words, and the check pops in. The
// row's frame clips the flare (SwipeActions' frame is overflow hidden). The
// sink and the sooner leave live in useRowExit; the strike in ScratchOff.
// Under the other kits DoneTick draws its child as it is. Values: core
// GRAPHITE_DONE. Web twin: apps/web/src/components/done-flare.tsx.
import * as React from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { Check } from 'lucide-react-native';
import { GRAPHITE_COLORS, GRAPHITE_DONE, GRAPHITE_MOTION, springPhysics } from '@homeup/core';
import { useStillMotion, useThemeMaterial } from '../theme/theme-provider';

const F = GRAPHITE_DONE.flare;
const CHECK = springPhysics(GRAPHITE_MOTION.check);
// The flare at its full size (60 px x 9): the done colour, 35% at 55% of the radius, clear at the edge (mock .flare i).
const BIG = F.size * F.scale;
const FLARE_FILL = {
  experimental_backgroundImage: `radial-gradient(circle closest-side, ${GRAPHITE_COLORS.done}, ${withAlpha(GRAPHITE_COLORS.done, F.mid)} ${Math.round(F.midAt * 100)}%, ${withAlpha(GRAPHITE_COLORS.done, 0)})`,
};

function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** Whether this theme ticks rows with the flare. */
export function useDoneFlare(): boolean {
  return useThemeMaterial().kit.done === 'flare';
}

export interface DoneTickProps {
  /** Turning this on plays the moment once (a fresh tick, not a row that was already done). */
  play: boolean;
  /** The tick (DoneTick) or its check mark (DonePop). */
  children: React.ReactNode;
  /**
   * A tick with no check of its own (a row's icon tile): its size and corner
   * radius. While the moment plays, the done face covers it and pops in; with
   * `done` (the row is done already) it stays, still.
   */
  face?: { size: number; radius: number; done?: boolean };
}

export function DoneTick({ play, children, face }: DoneTickProps) {
  const flare = useDoneFlare();
  if (!flare) return <>{children}</>;
  return (
    <FlareTick play={play} face={face}>
      {children}
    </FlareTick>
  );
}

function FlareTick({ play, children, face }: DoneTickProps) {
  const still = useStillMotion();
  const animate = play && !still;
  const grow = useSharedValue(0);
  const glow = useSharedValue(0);
  React.useEffect(() => {
    if (!animate) {
      grow.value = 0;
      glow.value = 0;
      return;
    }
    // The flare's scale rides the check spring; the
    // flare's opacity is a straight line up to its peak, then down.
    grow.value = 0;
    grow.value = withSpring(1, CHECK);
    glow.value = 0;
    glow.value = withSequence(
      withTiming(F.peak, {
        duration: F.fadeMs * F.peakAt,
        easing: Easing.linear,
      }),
      withTiming(0, {
        duration: F.fadeMs * (1 - F.peakAt),
        easing: Easing.linear,
      }),
    );
  }, [animate, grow, glow]);
  // The flare centres on the tick itself, measured, whatever the row stretches its box to.
  const [centre, setCentre] = React.useState<{ x: number; y: number } | null>(null);
  const onTick = React.useCallback((e: LayoutChangeEvent) => {
    const { x, y, width, height } = e.nativeEvent.layout;
    const next = { x: x + width / 2, y: y + height / 2 };
    setCentre((was) => (was && was.x === next.x && was.y === next.y ? was : next));
  }, []);
  const flareStyle = useAnimatedStyle(() => ({
    opacity: glow.value,
    // Drawn at its full size and scaled up from 1/9, so the gradient stays smooth.
    transform: [{ scale: (1 + grow.value * (F.scale - 1)) / F.scale }],
  }));
  return (
    <View style={styles.box}>
      {animate && centre ? (
        <Animated.View pointerEvents="none" style={[styles.flare, FLARE_FILL, { left: centre.x - BIG / 2, top: centre.y - BIG / 2 }, flareStyle]} />
      ) : null}
      <View onLayout={onTick}>{children}</View>
      {face && (play || face.done) ? <DoneFace size={face.size} radius={face.radius} animate={animate} /> : null}
    </View>
  );
}

/** The tick's done face (mock .tick .ok): the done colour with a dark check, popping in from .3. */
function DoneFace({ size, radius, animate }: { size: number; radius: number; animate: boolean }) {
  const pop = usePop(animate);
  return (
    <Animated.View pointerEvents="none" style={[styles.face, { width: size, height: size, borderRadius: radius, backgroundColor: GRAPHITE_COLORS.done }, pop]}>
      <Check size={size * GRAPHITE_DONE.ok.icon} color={GRAPHITE_DONE.ok.ink} strokeWidth={3} />
    </Animated.View>
  );
}

/** The pop on the check spring: scale from .3 to 1, opacity in over the first 60%. */
function usePop(animate: boolean) {
  // Start at the pop's first value, so the first frame does not show the check at full size.
  const pop = useSharedValue(animate ? 0 : 1);
  React.useEffect(() => {
    if (!animate) {
      pop.value = 1;
      return;
    }
    pop.value = 0;
    pop.value = withSpring(1, CHECK);
  }, [animate, pop]);
  return useAnimatedStyle(() => ({
    opacity: Math.min(1, Math.max(0, pop.value * 1.6)),
    transform: [{ scale: GRAPHITE_DONE.checkFrom + (1 - GRAPHITE_DONE.checkFrom) * pop.value }],
  }));
}

/** The check mark inside a ticked tick: under the flare kit it pops in from .3 on the check spring. */
export function DonePop({ play, children }: DoneTickProps) {
  const flare = useDoneFlare();
  const still = useStillMotion();
  const style = usePop(flare && play && !still);
  if (!flare) return <>{children}</>;
  return <Animated.View style={style}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  face: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  box: { alignItems: 'center', justifyContent: 'center' },
  flare: { position: 'absolute', width: BIG, height: BIG, borderRadius: BIG / 2 },
});
