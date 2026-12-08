// Pop motion, round 2 "open" and "roof": the page behind a sheet that grows
// out of a sticker shrinks a little as the sheet opens (core POP_GROW
// stageScale), and comes back as it closes. The app root wraps its pages and
// tab bar in <PopStage>; a sheet drives `popStageScale` on the UI thread. A
// sheet is its own window (an RN Modal), so it is never inside the stage.
import * as React from 'react';
import Animated, { makeMutable, useAnimatedStyle } from 'react-native-reanimated';

/** The scale of the app's pages and tab bar: 1 at rest. */
export const popStageScale = makeMutable(1);

export function PopStage({ children }: { children: React.ReactNode }) {
  const style = useAnimatedStyle(() => (popStageScale.value === 1 ? { transform: [{ scale: 1 }] } : { transform: [{ scale: popStageScale.value }] }));
  return <Animated.View style={[{ flex: 1 }, style]}>{children}</Animated.View>;
}
