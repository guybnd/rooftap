// Pop: All clear. Everything on today is done, and instead of a screen of
// its own Home stays where it is and one big sticker is stamped across it
// (Guy's pick "clear", 2026-12-07). The stamp drops in big and leaning, the
// page takes the blow, ink flies off its edge, and a streak sticker lands
// after it. A tap peels the stamp off; so does Back.
//
// Other themes keep the Moment screen (moment.tsx). The numbers are in core
// POP_ALL_CLEAR, the colours in POP/VAPOR.
import * as React from 'react';
import { BackHandler, Pressable, Text, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { POP_ALL_CLEAR, POP_INK, VAPOR, springPhysics } from '@homeup/core';
import { useStillMotion, useThemeMaterial } from '../theme/theme-provider';
import { POP_FACE } from '../theme/sketch';
import { InkDust } from './ink-dust';
import { celebrate as celebrateHaptic, commit as commitHaptic } from '../lib/haptics';

const LAND = springPhysics(POP_ALL_CLEAR.land);
const EASE_OUT = Easing.bezier(0.16, 1, 0.3, 1);
const EASE_IN = Easing.bezier(0.42, 0, 1, 1);
/** The stamp's own size. Wide enough for the words, short enough to leave Home readable. */
const STAMP = { width: 292, height: 100 } as const;

export interface AllClearStampProps {
  open: boolean;
  onDismiss: () => void;
  /** The all-clear streak, when there is one to show. */
  streak?: string;
}

export function AllClearStamp({ open, onDismiss, streak }: AllClearStampProps) {
  const material = useThemeMaterial();
  const still = useStillMotion();
  const night = material.scheme === 'dark';
  const { width: screenW } = useWindowDimensions();
  const ink = night ? VAPOR.ink : POP_INK;

  const drop = useSharedValue(still ? 1 : 0);
  const peel = useSharedValue(0);
  const streakIn = useSharedValue(still ? 1 : 0);
  const [dust, setDust] = React.useState(0);

  const leave = () => {
    if (still) {
      onDismiss();
      return;
    }
    peel.value = withTiming(1, { duration: POP_ALL_CLEAR.peelMs, easing: EASE_OUT });
    setTimeout(onDismiss, POP_ALL_CLEAR.peelMs);
  };

  React.useEffect(() => {
    if (!open) return;
    const { dropMs, hitAt, streakAfterMs } = POP_ALL_CLEAR;
    peel.value = 0;
    if (still) {
      drop.value = 1;
      streakIn.value = 1;
      return;
    }
    drop.value = 0;
    streakIn.value = 0;
    drop.value = withSequence(
      withTiming(hitAt, { duration: dropMs * hitAt, easing: EASE_IN }),
      withSpring(1, LAND)
    );
    const hit = setTimeout(() => {
      commitHaptic();
      setDust((d) => d + 1);
    }, dropMs * hitAt);
    const slap = setTimeout(() => {
      celebrateHaptic();
      streakIn.value = withSpring(1, LAND);
    }, streakAfterMs);
    return () => {
      clearTimeout(hit);
      clearTimeout(slap);
    };
    // The stamp plays once a day; it replays only when it opens again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, still]);

  // Back takes the stamp off, like a tap on it.
  React.useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      leave();
      return true;
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const stampStyle = useAnimatedStyle(() => {
    const { fromScale, fromTiltDeg, tiltDeg, hitAt, peelTiltDeg, peelRise } = POP_ALL_CLEAR;
    const v = drop.value;
    const k = Math.min(1, v / hitAt);
    const scale = v <= hitAt ? fromScale + (1 - fromScale) * k : 1 + (v - 1) * 0.12;
    const tilt = fromTiltDeg + (tiltDeg - fromTiltDeg) * k;
    const p = peel.value;
    return {
      opacity: Math.min(1, v / hitAt) * (1 - p),
      transform: [
        { translateX: p * screenW * 0.3 },
        { translateY: -p * peelRise },
        { rotate: `${tilt + p * peelTiltDeg}deg` },
        { scale: scale * (1 + p * 0.1) },
      ],
    };
  }, [screenW]);

  const streakStyle = useAnimatedStyle(() => {
    const v = streakIn.value;
    return {
      opacity: v * (1 - peel.value),
      transform: [{ scale: POP_ALL_CLEAR.streakFromScale + (1 - POP_ALL_CLEAR.streakFromScale) * v }, { rotate: `${3 - 6 * v}deg` }],
    };
  });

  if (!open || !material.pop) return null;

  const fill = night ? VAPOR.lemon : '#D2F53C';
  const shadow = night ? VAPOR.pink : ink;
  const streakFill = night ? VAPOR.lavender : '#FFE566';
  const streakShadow = night ? VAPOR.mint : ink;

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
      <Pressable
        onPress={leave}
        accessibilityRole="button"
        accessibilityLabel={`All clear. Everything on today is done.${streak ? ` ${streak}.` : ''} Dismiss`}
        style={{ alignItems: 'center' }}
      >
        <Animated.View
          style={[
            {
              width: STAMP.width,
              height: STAMP.height,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: fill,
              borderColor: ink,
              borderWidth: 3,
              borderRadius: 14,
              boxShadow: `5px 6px 0px 0px ${shadow}`,
            },
            stampStyle,
          ]}
        >
          <Text style={[POP_FACE, { fontSize: 38, lineHeight: 44, letterSpacing: -1, color: ink }]}>All clear</Text>
          {dust > 0 && <InkDust key={dust} width={STAMP.width} height={STAMP.height} colour={night ? VAPOR.pink : ink} shape={POP_ALL_CLEAR.dust} />}
        </Animated.View>
        {streak != null && (
          <Animated.View
            style={[
              {
                marginTop: 18,
                paddingHorizontal: 14,
                paddingVertical: 8,
                backgroundColor: streakFill,
                borderColor: ink,
                borderWidth: 2.5,
                borderRadius: 10,
                boxShadow: `3px 4px 0px 0px ${streakShadow}`,
              },
              streakStyle,
            ]}
          >
            <Text style={[POP_FACE, { fontSize: 15, color: ink }]}>{streak}</Text>
          </Animated.View>
        )}
      </Pressable>
    </View>
  );
}
