// Keeps phones in portrait and lets tablets and foldables turn and resize.
//
// The manifest no longer locks the app to portrait: Android 16 ignores that
// lock on large screens, and Google Play flags apps that set it. A phone
// still stays upright through this run-time lock. A screen whose shorter side
// is 600 dp or more (a tablet, an open foldable) gets no lock.
//
// Goes through requireOptionalNativeModule rather than importing
// expo-screen-orientation, whose entry throws at import when the native
// module is missing. APKs from before this change keep their manifest lock,
// so for them this does nothing.
import * as React from 'react';
import { Dimensions, Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

interface ScreenOrientationModule {
  lockAsync?: (orientationLock: number) => Promise<void>;
}

// expo-screen-orientation's OrientationLock values.
const ORIENTATION_DEFAULT = 0;
const ORIENTATION_PORTRAIT_UP = 3;

/** Android's large-screen line: a shorter side of 600 dp or more. */
export const LARGE_SCREEN_MIN_DP = 600;

/** The lock a window of this size gets: portrait for phones, none above the line. */
export function orientationLockFor(width: number, height: number): number {
  return Math.min(width, height) >= LARGE_SCREEN_MIN_DP ? ORIENTATION_DEFAULT : ORIENTATION_PORTRAIT_UP;
}

const native =
  Platform.OS === 'android' ? requireOptionalNativeModule<ScreenOrientationModule>('ExpoScreenOrientation') : null;

/** Applies the phone portrait lock now and whenever the screen size changes (a foldable opens). */
export function usePhonePortraitLock(): void {
  React.useEffect(() => {
    const lockAsync = native?.lockAsync;
    if (!lockAsync) return;
    let current: number | null = null;
    const apply = () => {
      const { width, height } = Dimensions.get('screen');
      const next = orientationLockFor(width, height);
      if (next === current) return;
      current = next;
      lockAsync(next).catch(() => {});
    };
    apply();
    const sub = Dimensions.addEventListener('change', apply);
    return () => sub.remove();
  }, []);
}
