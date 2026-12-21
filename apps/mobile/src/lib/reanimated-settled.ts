/**
 * Turns off Reanimated's hand-back of settled animated props to React (HOUP-915).
 *
 * Reanimated 4 (static flag FORCE_REACT_RENDER_FOR_SETTLED_ANIMATIONS, on by default) copies a view's
 * animated props into the component's React state, every 500 ms, once they are a second old, and first
 * deletes any that are two seconds old. The copied props sit last in the view's style, over everything
 * else (also ArriveView's rest net), for the life of the view.
 *
 * On a slow phone's cold start this goes wrong. While the UI thread is busy mounting Home for a second
 * or more, a block that waits to land (ArriveView: the count, the today bar, the Now card, the feed)
 * still has its clear first frame in the registry, and that frame is copied to React. If the JS thread
 * then misses the one-second window after the block lands (a stall of about a second is enough), the
 * landed frame is deleted before it is copied. React keeps the clear frame for good, and every later
 * render puts it back on the screen. Home then shows blank space in place of those blocks (Guy's and
 * Tegan's phones, Dec 2026). The emulator is too fast to show it.
 *
 * With the hand-back off, Reanimated keeps each view's latest animated props until the view unmounts
 * and applies them on every React commit, as Reanimated 3 did. The native flag stays on (its default):
 * a Pixel 8 A/B on Dec 20 put the return to Home about 60 ms faster with it on and this patch in place,
 * so this patch is what keeps Home safe on every APK. Keep it while the flag is on. The app's layout imports it after its screens (which load Reanimated) and before anything mounts.
 */
type Collector = { syncPropsBackToReact: () => void; registerInterval: () => void; unregisterInterval: () => void; intervalId: unknown };

export function stopSettledHandBack(given?: Collector): boolean {
  let gc: Collector | undefined = given;
  if (!gc) {
    try {
      // The same module instance Reanimated's own components use (Metro resolves the package's `src`).
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      gc = require('react-native-reanimated/src/PropsRegistryGarbageCollector').PropsRegistryGarbageCollector as Collector;
    } catch (error) {
      console.warn('[reanimated-settled] settled hand-back left on', error);
      return false;
    }
  }
  if (!gc || typeof gc.syncPropsBackToReact !== 'function') {
    console.warn('[reanimated-settled] settled hand-back left on: Reanimated changed');
    return false;
  }
  gc.syncPropsBackToReact = () => {};
  gc.registerInterval = () => {};
  // Should a view have mounted already, its timer still runs the old function: stop it.
  if (gc.intervalId != null) gc.unregisterInterval();
  return true;
}

stopSettledHandBack();
