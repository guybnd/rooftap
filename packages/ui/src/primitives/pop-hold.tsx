// Pop: holding a sticker (Guy's pick "hold" A, 2026-12-07). "The hold action
// needs some weight and feel to it too. Maybe the card sticker vibrates
// visibly and haptics into a pop."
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
import { useSharedValue, withRepeat, withSequence, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { POP_HOLD, askHoldZipperMs, springPhysics } from '@homeup/core';
import { useStillMotion } from '../theme/theme-provider';
import { holdPop, zipper } from '../lib/haptics';

const LIFT = springPhysics(POP_HOLD.lift);

export interface PopHold {
  /** 1 while the sticker shakes, with the lean and the shift it takes. */
  shake: SharedValue<number>;
  /** 0 at rest, 1 once the sticker has popped free and lifted. */
  lift: SharedValue<number>;
  /** The finger landed: start the shake and the buzz. */
  begin: () => void;
  /** The hold came through: pop and lift. */
  pop: () => void;
  /** The finger left, or something else took the touch: put it back. */
  end: () => void;
}

export function usePopHold(): PopHold {
  const shake = useSharedValue(0);
  const lift = useSharedValue(0);
  const still = useStillMotion();
  const timers = React.useRef<ReturnType<typeof setTimeout>[]>([]);

  const clear = React.useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }, []);
  React.useEffect(() => clear, [clear]);

  const begin = React.useCallback(() => {
    clear();
    if (still) return;
    const { shakeStepMs } = POP_HOLD;
    shake.value = withRepeat(
      withSequence(
        withTiming(1, { duration: shakeStepMs / 2 }),
        withTiming(-1, { duration: shakeStepMs }),
        withTiming(0, { duration: shakeStepMs / 2 })
      ),
      -1,
      false
    );
    askHoldZipperMs(POP_HOLD.ms).forEach((at, step) => {
      timers.current.push(setTimeout(() => zipper(step), at));
    });
  }, [clear, shake, still]);

  const pop = React.useCallback(() => {
    clear();
    shake.value = withTiming(0, { duration: 60 });
    holdPop();
    lift.value = still ? 1 : withSpring(1, LIFT);
  }, [clear, lift, shake, still]);

  const end = React.useCallback(() => {
    clear();
    shake.value = withTiming(0, { duration: 80 });
    lift.value = still ? 0 : withSpring(0, LIFT);
  }, [clear, lift, shake, still]);

  return React.useMemo(() => ({ shake, lift, begin, pop, end }), [shake, lift, begin, pop, end]);
}
