// Reanimated for screen tests: animated components are the plain react-native
// ones, shared values are plain objects and animations jump to their end.
import * as React from 'react';
import { FlatList, Image, ScrollView, Text, View } from 'react-native';
import { stubModule } from './stub-module';

const id = <T,>(v: T) => v;
/** An animation jumps to its end, and says it finished. */
const ends = <T,>(v: T, _config?: unknown, done?: (finished: boolean) => void) => {
  done?.(true);
  return v;
};
const animated = {
  View,
  Text,
  ScrollView,
  Image,
  FlatList,
  createAnimatedComponent: <T,>(c: T) => c,
};

function useSharedValue<T>(initial: T) {
  const [shared] = React.useState(() => {
    const box = {
      value: initial,
      get: () => box.value,
      set: (next: T) => {
        box.value = next;
      },
    };
    return box;
  });
  return shared;
}

/** Like the real one, an animated ref is a function to hand the view to, with the view on `current`. */
function useAnimatedRef() {
  const [ref] = React.useState(() => {
    const hold = Object.assign((node?: unknown) => {
      if (node !== undefined) hold.current = node;
      return hold.current;
    }, { current: null as unknown });
    return hold;
  });
  return ref;
}

/** `over` replaces parts of it, for a test that runs the frame loop by hand. */
export function reanimatedStub(over: Record<string, unknown> = {}) {
  return stubModule({
    default: animated,
    ...animated,
    useSharedValue,
    makeMutable: <T,>(value: T) => ({ value }),
    useDerivedValue: (fn: () => unknown) => ({ value: fn() }),
    useAnimatedStyle: (fn: () => object) => {
      try {
        return fn();
      } catch {
        return {};
      }
    },
    useAnimatedProps: (fn: () => object) => {
      try {
        return fn();
      } catch {
        return {};
      }
    },
    useAnimatedRef,
    useScrollOffset: () => useSharedValue(0),
    useAnimatedScrollHandler: () => () => {},
    useAnimatedReaction: () => {},
    useReducedMotion: () => true,
    useFrameCallback: () => ({ setActive: () => {} }),
    withTiming: ends,
    withSpring: ends,
    withDelay: (_ms: number, v: unknown) => v,
    withSequence: (...v: unknown[]) => v[v.length - 1],
    withRepeat: id,
    cancelAnimation: () => {},
    runOnJS: (fn: (...a: unknown[]) => unknown) => fn,
    runOnUI: (fn: (...a: unknown[]) => unknown) => fn,
    interpolate: (_v: number, _i: number[], out: number[]) => out[0],
    interpolateColor: (_v: number, _i: number[], out: string[]) => out[0],
    measure: () => null,
    scrollTo: () => {},
    ...over,
  }, { capitalised: 'chain' });
}
