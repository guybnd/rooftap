// Pop: a view that comes onto the page by itself, on one tween from a set look
// to its own (core `PopEnter`: a finished row back at the foot of its day, a day
// line that sticks on for a carried row).
//
// The tween starts on the UI thread two frames after the view is laid out, so it
// cannot run out before the native view is on the screen (redraw-on-screen.ts).
// Once it is over, React draws the view's own look as well (`rested`), so a lost
// last frame never leaves it hidden (the blank Home of PR 857).
import * as React from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { Easing, runOnJS, runOnUI, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import type { PopEnter } from '@homeup/core';
import { useStillMotion } from '../theme/theme-provider';

const RESTED = { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }, { rotate: '0deg' }] } as const;

export function PopEnterView({
  enter,
  play,
  style,
  children,
}: {
  /** The move. */
  enter: PopEnter;
  /** Decided when the view mounts: false draws it as it is, with no move. */
  play: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const still = useStillMotion();
  // Decided once, at the first draw: a later redraw never starts it again.
  const [plays] = React.useState(play && !still);
  const [rested, setRested] = React.useState(!plays);
  const t = useSharedValue(plays ? 0 : 1);
  const started = React.useRef(false);
  const [a, b, c, d] = enter.bezier;
  const from = enter.from;
  const onLayout = () => {
    if (!plays || started.current) return;
    started.current = true;
    const done = () => setRested(true);
    runOnUI(() => {
      'worklet';
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          t.value = withTiming(1, { duration: enter.ms, easing: Easing.bezier(a, b, c, d) }, (fin) => {
            if (fin) runOnJS(done)();
          });
        });
      });
    })();
  };
  const moved = useAnimatedStyle(() => {
    const u = t.value;
    const k = 1 - u;
    return {
      // Opacity eases on the curve's start and never overshoots.
      opacity: from.opacity + (1 - from.opacity) * Math.min(1, Math.max(0, u)),
      transform: [
        { translateY: (from.dy ?? 0) * k },
        { scale: 1 + ((from.scale ?? 1) - 1) * k },
        { rotate: `${(from.rotateDeg ?? 0) * k}deg` },
      ],
    };
  });
  return (
    <Animated.View onLayout={onLayout} style={[style, moved, rested ? RESTED : null]}>
      {children}
    </Animated.View>
  );
}
