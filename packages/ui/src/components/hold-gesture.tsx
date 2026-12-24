import * as React from 'react';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

/**
 * A press-and-hold that the UI thread times, not a JS timer.
 *
 * `Pressable`'s `onLongPress` starts a JS timer at press-in. If the JS thread is busy when the finger
 * lifts (a tab switch that renders a whole page on press-in), the timer runs before the queued lift, so a
 * quick tap counts as a hold. Gesture Handler's LongPress measures the hold natively and calls `onHold`
 * only when the finger really stayed down for `minDuration`, however late the JS thread hears about it.
 * Once the hold starts, it cancels the child's own press, so the child's `onPress` does not also fire.
 *
 * Wrap one pressable view: `<HoldGesture minDuration={450} onHold={open}><Pressable ... /></HoldGesture>`.
 * Keep an `accessibilityActions` "longpress" on the child for screen readers.
 */
export function HoldGesture({
  minDuration,
  onHold,
  enabled = true,
  maxDistance = 10,
  children,
}: {
  minDuration: number;
  onHold: () => void;
  enabled?: boolean;
  /** How far (px) the finger may drift before the hold gives up. */
  maxDistance?: number;
  children: React.ReactElement;
}) {
  const onHoldRef = React.useRef(onHold);
  onHoldRef.current = onHold;
  const gesture = React.useMemo(
    () =>
      Gesture.LongPress()
        .enabled(enabled)
        .minDuration(minDuration)
        .maxDistance(maxDistance)
        // A pressed sticker sinks away from a finger near its edge. Only the finger's own drift ends a hold.
        .shouldCancelWhenOutside(false)
        .runOnJS(true)
        .onStart(() => onHoldRef.current()),
    [enabled, minDuration, maxDistance],
  );
  return <GestureDetector gesture={gesture}>{children}</GestureDetector>;
}
