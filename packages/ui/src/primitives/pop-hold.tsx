// Pop: holding a sticker (Guy's pick "hold" A, 2026-12-07). "The hold action
// needs some weight and feel to it too. Maybe the card sticker vibrates
// visibly and haptics into a pop."
//
// The shake is the mock's own (core popHoldShake): still for the first 120 ms,
// then faster and harder as the hold fills.
//
// So the sticker shakes where it is while the buzz builds under it, and at
// the end it pops free and lifts off the page. The buzz is the + button's
// zipper ramp squeezed into the hold (core askHoldZipperMs), quiet at the
// start so a tap makes no sound. A press shorter than POP_HOLD.ms is still
// a tap.
//
// Nothing shakes and nothing buzzes under reduced motion: the lift just
// happens, and the pop still fires, because the pop is the answer to the
// hold and not decoration.
import * as React from 'react';
import { Easing, cancelAnimation, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { POP_HOLD, askHoldZipperMs, springPhysics } from '@homeup/core';
import { useStillMotion } from '../theme/theme-provider';
import { holdPop, zipper } from '../lib/haptics';

const LIFT = springPhysics(POP_HOLD.lift);
// The mock's EASE.out.
const UNWIND = Easing.bezier(0.16, 1, 0.3, 1);

export interface PopHold {
  /** How long the hold has run, in ms: core `popHoldShake` turns it into the tremble. */
  clock: SharedValue<number>;
  /** 1 while the tremble shows; it runs to 0 as the sticker unwinds. */
  shake: SharedValue<number>;
  /** 0 at rest, 1 once the sticker has popped free and lifted. */
  lift: SharedValue<number>;
  /** True under still motion: nothing shakes, the lift just happens. */
  still: boolean;
  /** The finger landed: start the buzz (the gesture starts the shake with `popHoldShakeOn`). */
  begin: () => void;
  /** The hold came through: the pop's buzz (the gesture lifts the row with `popHoldPopUp`). */
  pop: () => void;
  /** The finger left, or something else took the touch: put it back. */
  end: () => void;
  /**
   * Back at rest at once, with no move: for a row that was hidden while its lifted copy
   * was on the page (the mock's lift puts the row at rest as the copy takes over).
   */
  rest: () => void;
}

// The moves themselves run on the UI thread, straight from the gesture: a
// busy JS thread must not make the shake start late or the pop wait.
export function popHoldShakeOn(clock: SharedValue<number>, shake: SharedValue<number>) {
  'worklet';
  cancelAnimation(shake);
  shake.value = 1;
  clock.value = 0;
  clock.value = withTiming(POP_HOLD.ms, { duration: POP_HOLD.ms, easing: Easing.linear });
}
export function popHoldPopUp(clock: SharedValue<number>, shake: SharedValue<number>, lift: SharedValue<number>) {
  'worklet';
  cancelAnimation(clock);
  shake.value = withTiming(0, { duration: 60 });
  lift.value = withSpring(1, LIFT);
}
export function popHoldUnwind(clock: SharedValue<number>, shake: SharedValue<number>, lift: SharedValue<number>) {
  'worklet';
  cancelAnimation(clock);
  shake.value = withTiming(0, { duration: POP_HOLD.unwindMs, easing: UNWIND });
  lift.value = withSpring(0, LIFT);
}

export function usePopHold(): PopHold {
  const clock = useSharedValue(0);
  const shake = useSharedValue(0);
  const lift = useSharedValue(0);
  const still = useStillMotion();
  const timers = React.useRef<ReturnType<typeof setTimeout>[]>([]);

  const clear = React.useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }, []);
  React.useEffect(() => clear, [clear]);

  // What is left for the JS thread: the buzz.
  const begin = React.useCallback(() => {
    clear();
    if (still) return;
    askHoldZipperMs(POP_HOLD.ms).forEach((at, step) => {
      timers.current.push(setTimeout(() => zipper(step), at));
    });
  }, [clear, still]);

  const pop = React.useCallback(() => {
    clear();
    holdPop();
  }, [clear]);

  const end = React.useCallback(() => {
    clear();
    // A lift that closes from the JS side (a move was picked) lets the row down here.
    cancelAnimation(clock);
    shake.value = withTiming(0, { duration: POP_HOLD.unwindMs, easing: UNWIND });
    lift.value = still ? 0 : withSpring(0, LIFT);
  }, [clear, clock, lift, shake, still]);

  const rest = React.useCallback(() => {
    clear();
    cancelAnimation(clock);
    cancelAnimation(shake);
    cancelAnimation(lift);
    clock.value = 0;
    shake.value = 0;
    lift.value = 0;
  }, [clear, clock, lift, shake]);

  return React.useMemo(
    () => ({ clock, shake, lift, still, begin, pop, end, rest }),
    [clock, shake, lift, still, begin, pop, end, rest]
  );
}
