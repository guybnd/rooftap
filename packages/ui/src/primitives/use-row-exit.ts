// HOUP-120: state-machine port of apps/web/src/app/tasks/task-row.tsx's
// `useRowExit` — the "complete settles for a beat, then collapses" /
// "snooze slides out" choreography behind a swipeable row. Web transitions a
// CSS `grid-template-rows: 1fr -> 0fr` for the collapse; RN has no
// grid/auto-height transition to lean on, so this fades + translates instead
// (the same trade-off `ListItemBody` already made with Reanimated
// FadeIn/FadeOut in list-item.tsx). Lives in packages/ui (not app-local)
// because it shares swipe-actions.tsx's `useSharedValue`/`withTiming`
// mutation pattern — any row wired to `SwipeActions` can reuse it.
import * as React from 'react';
import { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { GRAPHITE_DONE } from '@homeup/core';
import { success } from '../lib/haptics';
import { useStillMotion, useThemeMaterial } from '../theme/theme-provider';

const COMPLETE_BEAT_MS = 1200;
const ROW_EXIT_MS = 240;

export type RowExitPhase = 'idle' | 'done-settling' | 'collapsing' | 'snoozing';

export function useRowExit<TSnoozeReason = void>(onComplete: () => void, onSnoozed: (reason: TSnoozeReason) => void) {
  const [phase, setPhase] = React.useState<RowExitPhase>('idle');
  const timers = React.useRef<ReturnType<typeof setTimeout>[]>([]);
  const opacity = useSharedValue(1);
  const translateX = useSharedValue(0);
  // Theme kit `done: 'flare'` (Graphite): the ticked row sinks into the page
  // (2 px down, to .985) over 300 ms and leaves after 700 ms (GRAPHITE_DONE).
  const flare = useThemeMaterial().kit.done === 'flare';
  const still = useStillMotion();
  const sink = useSharedValue(0);
  const beatMs = flare ? GRAPHITE_DONE.leaveAfterMs : COMPLETE_BEAT_MS;

  const clearTimers = React.useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }, []);

  React.useEffect(() => clearTimers, [clearTimers]);

  const startComplete = React.useCallback(() => {
    setPhase((p) => {
      if (p !== 'idle') return p;
      success();
      if (flare && !still) sink.value = withTiming(1, { duration: GRAPHITE_DONE.sink.ms, easing: Easing.out(Easing.quad) });
      timers.current.push(
        setTimeout(() => {
          setPhase('collapsing');
          opacity.value = withTiming(0, { duration: ROW_EXIT_MS });
          timers.current.push(setTimeout(onComplete, ROW_EXIT_MS));
        }, beatMs)
      );
      return 'done-settling';
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onComplete, beatMs, flare, still]);

  const cancelComplete = React.useCallback(() => {
    clearTimers();
    opacity.value = withTiming(1, { duration: ROW_EXIT_MS });
    translateX.value = withTiming(0, { duration: ROW_EXIT_MS });
    sink.value = withTiming(0, { duration: ROW_EXIT_MS });
    setPhase('idle');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clearTimers]);

  const startSnooze = React.useCallback(
    (reason: TSnoozeReason) => {
      setPhase((p) => {
        if (p !== 'idle') return p;
        opacity.value = withTiming(0, { duration: ROW_EXIT_MS });
        translateX.value = withTiming(-80, { duration: ROW_EXIT_MS });
        timers.current.push(setTimeout(() => onSnoozed(reason), ROW_EXIT_MS));
        return 'snoozing';
      });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    },
    [onSnoozed]
  );

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [
      { translateX: translateX.value },
      { translateY: sink.value * GRAPHITE_DONE.sink.y },
      { scale: 1 + (GRAPHITE_DONE.sink.scale - 1) * sink.value },
    ],
  }));

  return {
    phase,
    pendingDone: phase === 'done-settling' || phase === 'collapsing',
    startComplete,
    cancelComplete,
    startSnooze,
    animatedStyle,
  };
}
