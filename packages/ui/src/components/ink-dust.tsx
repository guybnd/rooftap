// Pop: the ink that flies off a stamp as it hits. Short ticks leave the
// stamp's edge along an ellipse round it, grow a little, stretch thin and
// fade. Nothing moves under reduced motion. The card stamp and the All clear
// stamp both use it, each with its own numbers (core POP_CARD_STAMP.dust,
// POP_ALL_CLEAR.dust).
import * as React from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { useStillMotion } from '../theme/theme-provider';

const DUST_EASE = Easing.bezier(0.16, 1, 0.3, 1);

export interface InkDustShape {
  /** How many ticks leave the stamp. */
  count: number;
  /** How long they take. */
  ms: number;
  /** How far outside the stamp's edge they start. */
  gap: number;
  /** How much further they travel, as a share of that distance. */
  grow: number;
  /** When in the flight they start to fade. */
  fadeAt: number;
}

export function InkDust({ width, height, colour, shape }: { width: number; height: number; colour: string; shape: InkDustShape }) {
  const still = useStillMotion();
  const fly = useSharedValue(0);
  React.useEffect(() => {
    fly.value = withTiming(1, { duration: shape.ms, easing: DUST_EASE });
  }, [fly, shape.ms]);
  if (still) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: width / 2, top: height / 2, width: 0, height: 0 }}>
      {Array.from({ length: shape.count }, (_, i) => (
        <DustTick
          key={i}
          fly={fly}
          shape={shape}
          angle={(i / shape.count) * Math.PI * 2 + 0.45}
          rx={width / 2 + shape.gap}
          ry={height / 2 + shape.gap}
          colour={colour}
        />
      ))}
    </View>
  );
}

function DustTick({ fly, angle, rx, ry, colour, shape }: { fly: SharedValue<number>; angle: number; rx: number; ry: number; colour: string; shape: InkDustShape }) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const turn = Math.atan2(sin * ry, cos * rx);
  const { grow, fadeAt } = shape;
  const style = useAnimatedStyle(() => {
    const p = fly.value;
    const k = 1 + grow * p;
    return {
      opacity: p <= 0 ? 0 : p < fadeAt ? 1 : (1 - p) / (1 - fadeAt),
      transform: [{ translateX: cos * rx * k }, { translateY: sin * ry * k }, { rotate: `${turn}rad` }, { scaleX: 1 - p * 0.5 }],
    };
  }, [cos, sin, rx, ry, turn, grow, fadeAt]);
  return <Animated.View style={[{ position: 'absolute', left: -5, top: -1.25, width: 10, height: 2.5, borderRadius: 2, backgroundColor: colour }, style]} />;
}
