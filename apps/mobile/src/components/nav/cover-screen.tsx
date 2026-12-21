// The screens over the tabs (Settings, detail pages): each sits in a CoverScreen (RootStack's screenLayout).
// When a route takes the app from such a screen to a tab page (lib/tab-routes.ts useOpenRoute), the screen
// goes from view at once, on the UI thread, before the stack takes it away: on Android the stack's exit
// fades it over the tabs for up to 90 ms while the tab page runs its own move, and two pages showed at once
// (HOUP-1011, Pixel frames Dec 21 2026). Asking the stack for no exit animation did not reach the native
// screen in time (Fabric mounts only the newest tree), so the screen hides its own content instead.
import * as React from 'react';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { addCoverScreen } from './cover-pages';

/** If the route that hid a screen never took it away (it failed, or went nowhere), the screen shows again after this. */
export const COVER_RESTORE_MS = 1500;


const FILL = { flex: 1 } as const;

/** `tabs`: the root route that holds the tab pages, which never hides. */
export function CoverScreen({ tabs, children }: { tabs: boolean; children: React.ReactNode }) {
  const shown = useSharedValue(1);
  React.useEffect(() => {
    if (tabs) return;
    let restore: ReturnType<typeof setTimeout> | undefined;
    const hide = () => {
      shown.value = 0;
      clearTimeout(restore);
      restore = setTimeout(() => {
        shown.value = 1;
      }, COVER_RESTORE_MS);
    };
    const off = addCoverScreen(hide);
    return () => {
      off();
      clearTimeout(restore);
    };
  }, [tabs, shown]);
  const style = useAnimatedStyle(() => ({ opacity: shown.value }));
  return <Animated.View style={[FILL, style]}>{children}</Animated.View>;
}
