// Check-off (Guy's pick C, Dec 6): while a just-ticked item waits in place,
// a tilted Done sticker slams onto the end of its row: it drops in big and
// faded, squashes past its size on impact (one firm haptic), then settles.
// Rows render it in their trailing slot only while the item is held, so the
// Completed list stays calm. Timings: core DONE_STAMP. Web twin:
// apps/web/src/components/done-stamp.tsx.
import * as React from 'react';
import { Text } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { DONE_STAMP, POP_INK, VAPOR } from '@homeup/core';
import { cn } from '../lib/cn';
import { commit } from '../lib/haptics';
import { useStillMotion, useThemeMaterial } from '../theme/theme-provider';
import { POP_FACE } from '../theme/sketch';

export function DoneStamp({ play = true }: { play?: boolean }) {
  const material = useThemeMaterial();
  const still = useStillMotion();
  const animate = play && !still;
  const t = useSharedValue(animate ? 0 : 1);
  React.useEffect(() => {
    if (!animate) return;
    const { delayMs, slamMs, hitAt } = DONE_STAMP;
    t.value = withDelay(
      delayMs,
      withSequence(
        withTiming(hitAt, { duration: slamMs * hitAt, easing: Easing.in(Easing.quad) }),
        withTiming(1, { duration: slamMs * (1 - hitAt), easing: Easing.out(Easing.quad) })
      )
    );
    const hit = setTimeout(commit, delayMs + slamMs * hitAt);
    return () => clearTimeout(hit);
  }, [animate, t]);

  const style = useAnimatedStyle(() => {
    const { hitAt, fromScale, fromTiltDeg, squashScale, overshootScale, tiltDeg } = DONE_STAMP;
    const v = t.value;
    let scale: number;
    let tilt: number;
    if (v <= hitAt) {
      const k = v / hitAt;
      scale = fromScale + (squashScale - fromScale) * k;
      tilt = fromTiltDeg + (tiltDeg - fromTiltDeg) * k;
    } else {
      const k = (v - hitAt) / (1 - hitAt);
      scale = k < 0.55 ? squashScale + (overshootScale - squashScale) * (k / 0.55) : overshootScale + (1 - overshootScale) * ((k - 0.55) / 0.45);
      tilt = tiltDeg;
    }
    return { opacity: Math.min(1, v / hitAt), transform: [{ rotate: `${tilt}deg` }, { scale }] };
  });

  const night = material.scheme === 'dark';
  const ink = night ? VAPOR.ink : POP_INK;
  const popStyle = material.pop
    ? { backgroundColor: night ? VAPOR.lemon : DONE_STAMP.fill, borderColor: ink, borderWidth: 2.5, borderRadius: 8, boxShadow: `3px 3px 0px 0px ${night ? '#0d0020' : ink}` }
    : undefined;

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className={cn('ml-2 h-[28px] justify-center px-2.5', !material.pop && 'rounded-md bg-success')}
      style={[popStyle, style]}
    >
      <Text style={material.pop ? [POP_FACE, { fontSize: 14, color: ink }] : undefined} className={material.pop ? undefined : 'text-sm font-bold text-success-foreground'}>
        Done
      </Text>
    </Animated.View>
  );
}
