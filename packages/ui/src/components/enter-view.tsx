import * as React from 'react';
import Animated from 'react-native-reanimated';
import { useStillMotion } from '../theme';

/**
 * An `Animated.View` that comes in with an `entering` animation, and is simply there when motion is off (the
 * phone's "Remove animations", or the e-paper theme).
 *
 * Reanimated 4.5 hides a new view until the first step of its entrance. With animations off there is one step
 * only, and Android drops it when the view is not mounted yet, so the view stayed invisible: no message
 * ("Saved", Undo) could be seen (HOUP-1232). Every entrance in the app goes through this
 * (`enter-view.test.ts`).
 */
export function EnterView({ entering, ...props }: React.ComponentProps<typeof Animated.View>) {
  return <Animated.View entering={useStillMotion() ? undefined : entering} {...props} />;
}
