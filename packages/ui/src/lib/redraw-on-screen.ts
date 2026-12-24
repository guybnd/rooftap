// A view that mounts and animates at once can miss its own animation on a slow phone: the
// animation runs out on the UI thread before the native view is on the screen, its last frame is
// lost, and the view keeps the first look it was drawn with (a command that never shows, a lip
// that never draws). The same cause left blank blocks on Home (arrive.tsx, `rested`).
//
// `useRedrawOnScreen` gives a shared value to read inside the view's animated style or props, and
// an `onLayout` handler. Once the view is laid out, two UI frames later, the value ticks, so the
// style is worked out again from the values as they are now and drawn on the real view.
//
// A value that an effect sets right after React drew has the same fault: React's own update can
// reach the view after the value did, with the value from before, and that one stays (a row that
// stayed pale after its file was carried). Call `onScreen` after such a set too.
import { runOnUI, useSharedValue, type SharedValue } from 'react-native-reanimated';
import type { LayoutChangeEvent } from 'react-native';

export function useRedrawOnScreen(): { drawn: SharedValue<number>; onScreen: (e?: LayoutChangeEvent) => void } {
  const drawn = useSharedValue(0);
  const onScreen = () => {
    runOnUI(() => {
      'worklet';
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          drawn.value = drawn.value + 1;
        });
      });
    })();
  };
  return { drawn, onScreen };
}
