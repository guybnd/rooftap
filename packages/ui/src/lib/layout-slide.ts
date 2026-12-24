import { LinearTransition, type EasingFunction, type EasingFunctionFactory, type LayoutAnimationFunction, type SharedValue } from 'react-native-reanimated';

interface Move {
  onStart: (self: Move, value: unknown, now: number, previous: unknown) => void;
  onFrame: (self: Move, now: number) => boolean;
}

/**
 * Makes each move stand at its end for one frame before it says that it is over.
 *
 * Reanimated 4.5 throws away the frame that a layout transition ends on: the end is told in the same step
 * as the last place, and a slide that is over is skipped when the frame is drawn
 * (LayoutAnimationsProxy_Legacy.cpp, `addOngoingAnimations`). On a quiet phone that is a hair. On a phone
 * that stalls near the end it is all the slide had left, and with less motion it is the whole way: the row
 * stays there until its next move, because React believes it is in its place. Fixed in Reanimated 4.6, in
 * native code.
 */
export function landBeforeTheEnd(moves: Record<string, Move>): void {
  'worklet';
  // Not a `for` loop: its rounds would share one `there` on the phone (`worklet-loops.test.ts`).
  Object.values(moves).forEach((move) => {
    const start = move.onStart;
    // As it starts, because with less motion the start puts another `onFrame` in.
    move.onStart = (self, value, now, previous) => {
      start(self, value, now, previous);
      const frame = self.onFrame;
      let there = false;
      self.onFrame = (own, at) => {
        if (there) return true;
        there = frame(own, at);
        return false;
      };
    };
  });
}

/**
 * The slide of a view to its new place in the layout, for an Animated view's `layout` prop. Every layout
 * transition in the app is this one (`layout-slide.test.ts`).
 *
 * With `running`, a slide counts itself there for as long as it runs.
 */
export function layoutSlide(ms: number, easing?: EasingFunction | EasingFunctionFactory, running?: SharedValue<number>): LayoutAnimationFunction {
  const timed = LinearTransition.duration(ms);
  const slide = (easing ? timed.easing(easing) : timed).build();
  return (values) => {
    'worklet';
    const made = slide(values);
    landBeforeTheEnd(made.animations as unknown as Record<string, Move>);
    if (!running) return made;
    running.value += 1;
    return {
      ...made,
      // Also called for a slide that another one takes over.
      callback: () => {
        running.value = Math.max(0, running.value - 1);
      },
    };
  };
}
