// A row's name changing under the eye (HOUP-1133, Guy's pick tidy B of Dec 23
// 2026): the old name goes up and fades, the new one springs up into its
// place, and the row's tile jumps. A row mounts these only while its name
// changes, so rows at rest run no animation hook. Core NAME_SWAP has the
// numbers and use-tidy.ts the order. Web twin: apps/web
// components/ui/name-swap.tsx.
import * as React from 'react';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { NAME_SWAP, springPhysics } from '@homeup/core';
import { useStillMotion } from '../theme/theme-provider';

const NAME_IN = springPhysics(NAME_SWAP.spring);
const TILE_IN = springPhysics(NAME_SWAP.tile.spring);
const OUT = { duration: NAME_SWAP.outMs, easing: Easing.in(Easing.quad) };

/** Mount it around the old name: that leaves at once. `name` changing brings the new one in. */
export function NameSwap({ name, children }: { name: string; children: React.ReactNode }) {
  const still = useStillMotion();
  const y = useSharedValue(0);
  const opacity = useSharedValue(1);
  const old = React.useRef(name);
  React.useEffect(() => {
    if (still) return;
    if (old.current === name) {
      y.value = withTiming(-NAME_SWAP.by, OUT);
      opacity.value = withTiming(0, OUT);
      return;
    }
    old.current = name;
    opacity.value = 1;
    y.value = NAME_SWAP.by;
    y.value = withSpring(0, NAME_IN);
  }, [name, still, y, opacity]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value, transform: [{ translateY: y.value }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

/** The tile next to it: one jump as the name changes. `now`: it jumps as it is mounted, for something done to the file. */
export function TileJump({ name, now = false, children }: { name: string; now?: boolean; children: React.ReactNode }) {
  const still = useStillMotion();
  const scale = useSharedValue(1);
  const old = React.useRef(now ? null : name);
  React.useEffect(() => {
    if (old.current === name) return;
    old.current = name;
    if (still) return;
    scale.value = NAME_SWAP.tile.from;
    scale.value = withSpring(1, TILE_IN);
  }, [name, still, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}
