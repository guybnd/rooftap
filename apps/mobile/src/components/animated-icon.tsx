import { Image } from 'expo-image';
import * as SplashScreen from 'expo-splash-screen';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';
import { onLaunchReady } from '@/lib/launch-ready';
import { isHomePath, useRouteSelect } from '@/lib/route-now';
import Animated, { Easing, Keyframe, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { SPLASH_ICON } from './splash-icon';

const INITIAL_SCALE_FACTOR = Dimensions.get('screen').height / 90;
const DURATION = 600;

// The overlay picks up where the native splash (app.config.ts's
// expo-splash-screen plugin) leaves off, so it must match it exactly: same
// background, same icon, same 76dp width. It was still the create-expo-app
// starter's blue Expo-logo screen, which flashed between the two.
const SPLASH_BACKGROUND = '#030406';
const SPLASH_ICON_SIZE = 76;

/** The logo holds for this long after it is on screen, then fades over FADE_MS (the old keyframe: full to 20%, gone by 70% of 600 ms). */
const HOLD_MS = 120;
const FADE_MS = 300;
/** If the logo never reports it is drawn, the overlay still goes after this long. */
const GIVE_UP_MS = 4000;
/** After the hand-over, the overlay waits at most this long for the first page to draw (no household yet, a slow first sign-in). */
const READY_GIVE_UP_MS = 3000;

/**
 * One view, mounted once: the native splash hands over only when the
 * overlay's logo is actually drawn (expo-image `onDisplay`), and the same view
 * then fades out (HOUP-763). Before, the native splash went on the overlay's
 * first layout, while the logo image was still loading, so a slow start showed
 * a black screen for seconds; then a second, newly mounted overlay brought the
 * logo back over the app before it faded.
 */
export function AnimatedSplashOverlay() {
  const [visible, setVisible] = useState(true);
  const opacity = useSharedValue(1);
  const handed = useRef(false);
  const fading = useRef(false);
  const shownAt = useRef(0);
  const [handedOver, setHandedOver] = useState(false);
  // Guy, Dec 20 2026: the logo stays until the first page has drawn, so a cold start never shows a half-built Home.
  const [pageReady, setPageReady] = useState(false);
  // The overlay waits on the sign-in check ('/') and Home, which says when it has drawn (lib/launch-ready.ts).
  // Through route-now (lib/route-now.ts): renders only when the answer changes, not on every page change.
  const onOtherPage = useRouteSelect((path) => path !== null && !isHomePath(path));

  const fadeOut = useCallback(() => {
    if (fading.current) return;
    fading.current = true;
    // The logo still holds HOLD_MS after it was first on screen; the page's frame lands first.
    const hold = Math.max(0, HOLD_MS - (Date.now() - shownAt.current));
    // The rest state lives in React too: the overlay goes even if the fade's last frame is lost.
    setTimeout(() => setVisible(false), hold + FADE_MS + 500);
    requestAnimationFrame(() => {
      opacity.value = withDelay(
        hold,
        withTiming(0, { duration: FADE_MS }, (finished) => {
          'worklet';
          if (finished) scheduleOnRN(setVisible, false);
        })
      );
    });
  }, [opacity]);

  const handOver = useCallback(() => {
    if (handed.current) return;
    handed.current = true;
    shownAt.current = Date.now();
    SplashScreen.hideAsync().finally(() => setHandedOver(true));
  }, []);

  useEffect(() => {
    // The overlay hands over even if the logo never reports it is drawn.
    const giveUp = setTimeout(handOver, GIVE_UP_MS);
    return () => clearTimeout(giveUp);
  }, [handOver]);

  useEffect(() => onLaunchReady(() => setPageReady(true)), []);

  useEffect(() => {
    if (!handedOver) return;
    if (pageReady || onOtherPage) {
      fadeOut();
      return;
    }
    // Home never drew (no household yet, or a slow first fetch): the overlay still goes.
    const giveUp = setTimeout(fadeOut, READY_GIVE_UP_MS);
    return () => clearTimeout(giveUp);
  }, [handedOver, pageReady, onOtherPage, fadeOut]);

  const fade = useAnimatedStyle(() => ({ opacity: opacity.value }));

  if (!visible) return null;
  return (
    // It takes touches until it is gone, as before, so a tap on the logo never lands on a row under it.
    <Animated.View style={[styles.splashOverlay, fade]}>
      <Image style={styles.splashIcon} source={SPLASH_ICON} onDisplay={handOver} />
    </Animated.View>
  );
}

const keyframe = new Keyframe({
  0: {
    transform: [{ scale: INITIAL_SCALE_FACTOR }],
  },
  100: {
    transform: [{ scale: 1 }],
    easing: Easing.elastic(0.7),
  },
});

const logoKeyframe = new Keyframe({
  0: {
    transform: [{ scale: 1.3 }],
    opacity: 0,
  },
  40: {
    transform: [{ scale: 1.3 }],
    opacity: 0,
    easing: Easing.elastic(0.7),
  },
  100: {
    opacity: 1,
    transform: [{ scale: 1 }],
    easing: Easing.elastic(0.7),
  },
});

const glowKeyframe = new Keyframe({
  0: {
    transform: [{ rotateZ: '0deg' }],
  },
  100: {
    transform: [{ rotateZ: '7200deg' }],
  },
});

export function AnimatedIcon() {
  return (
    <View style={styles.iconContainer}>
      <Animated.View entering={glowKeyframe.duration(60 * 1000 * 4)} style={styles.glow}>
        <Image style={styles.glow} source={require('@/assets/images/logo-glow.png')} />
      </Animated.View>

      <Animated.View entering={keyframe.duration(DURATION)} style={styles.background} />
      <Animated.View style={styles.imageContainer} entering={logoKeyframe.duration(DURATION)}>
        <Image style={styles.image} source={require('@/assets/images/expo-logo.png')} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  imageContainer: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  glow: {
    width: 201,
    height: 201,
    position: 'absolute',
  },
  iconContainer: {
    justifyContent: 'center',
    alignItems: 'center',
    width: 128,
    height: 128,
    zIndex: 100,
  },
  image: {
    width: 76,
    height: 71,
  },
  background: {
    borderRadius: 40,
    experimental_backgroundImage: `linear-gradient(180deg, #3C9FFE, #0274DF)`,
    width: 128,
    height: 128,
    position: 'absolute',
  },
  splashIcon: {
    width: SPLASH_ICON_SIZE,
    height: SPLASH_ICON_SIZE,
  },
  splashOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: SPLASH_BACKGROUND,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
  },
});
