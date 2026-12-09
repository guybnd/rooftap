// Check-off (Guy's pick C, Dec 6): while a just-ticked item waits in place,
// a tilted Done sticker slams onto the end of its row: it drops in big and
// faded, squashes past its size on impact (one firm haptic), then settles.
// Rows render it in their trailing slot only while the item is held, so the
// Completed list stays calm. Timings: core DONE_STAMP. Web twin:
// apps/web/src/components/done-stamp.tsx.
//
// `big` is the stamp on Home's big card (Hearth 8.2, Guy's pick "stamp"):
// the same slam, larger, and `onHit` tells the card when it lands.
import * as React from 'react';
import { Text } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { DONE_STAMP, POP_INK, VAPOR } from '@homeup/core';
import { cn } from '../lib/cn';
import { commit } from '../lib/haptics';
import { useStillMotion, useThemeMaterial } from '../theme/theme-provider';
import { POP_FACE } from '../theme/sketch';
import { stickerStyle } from '../lib/sticker-style';

export interface DoneStampProps {
  play?: boolean;
  /** The big card's stamp: larger, with a heavier outline. */
  big?: boolean;
  /** Wait before the stamp drops. Default: core DONE_STAMP.delayMs. */
  delayMs?: number;
  /** Called as the stamp hits, or at once when motion is still. */
  onHit?: () => void;
  /**
   * Under theme kit `done: 'flare'` there is no stamp and the hit is at once,
   * with one firm haptic. A row that already fired its own haptic at the tick
   * passes `quiet`, so the two do not double.
   */
  quiet?: boolean;
}

export function DoneStamp(props: DoneStampProps) {
  // Theme kit `done: 'flare'` (Graphite) marks a tick with DoneTick's flare
  // instead: no stamp, and the hit is at once.
  const flare = useThemeMaterial().kit.done === 'flare';
  if (flare) return <NoStamp play={props.play ?? true} quiet={props.quiet} onHit={props.onHit} />;
  return <Stamp {...props} />;
}

function NoStamp({ play, quiet, onHit }: { play: boolean; quiet?: boolean; onHit?: () => void }) {
  const hitRef = React.useRef(onHit);
  hitRef.current = onHit;
  React.useEffect(() => {
    if (!play) return;
    if (!quiet) commit();
    hitRef.current?.();
    // The hit happens once, as the stamp would.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [play]);
  return null;
}

function Stamp({ play = true, big = false, delayMs = DONE_STAMP.delayMs, onHit }: DoneStampProps) {
  const material = useThemeMaterial();
  const still = useStillMotion();
  const animate = play && !still;
  const t = useSharedValue(animate ? 0 : 1);
  const hitRef = React.useRef(onHit);
  hitRef.current = onHit;
  React.useEffect(() => {
    if (!animate) {
      if (play) hitRef.current?.();
      return;
    }
    const { slamMs, hitAt } = DONE_STAMP;
    t.value = withDelay(
      delayMs,
      withSequence(
        withTiming(hitAt, { duration: slamMs * hitAt, easing: Easing.in(Easing.quad) }),
        withTiming(1, { duration: slamMs * (1 - hitAt), easing: Easing.out(Easing.quad) })
      )
    );
    const hit = setTimeout(() => {
      commit();
      hitRef.current?.();
    }, delayMs + slamMs * hitAt);
    return () => clearTimeout(hit);
    // The stamp plays once: a new delay or handler does not replay it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [animate, t]);

  const style = useAnimatedStyle(() => {
    const { hitAt, fromScale, fromTiltDeg, squashScale, overshootScale, tiltDeg } = DONE_STAMP;
    const v = t.value;
    let scale: number;
    let tilt: number;
    if (v <= hitAt) {
      const k = v / hitAt;
      scale = fromScale + (squashScale - fromScale) * k;
      tilt = fromTiltDeg + (tiltDeg - fromTiltDeg) * k;
    } else {
      const k = (v - hitAt) / (1 - hitAt);
      scale = k < 0.55 ? squashScale + (overshootScale - squashScale) * (k / 0.55) : overshootScale + (1 - overshootScale) * ((k - 0.55) / 0.45);
      tilt = tiltDeg;
    }
    return { opacity: Math.min(1, v / hitAt), transform: [{ rotate: `${tilt}deg` }, { scale }] };
  });

  const night = material.scheme === 'dark';
  const ink = night ? VAPOR.ink : POP_INK;
  const popStyle = material.pop
    ? {
        ...stickerStyle(
          { fill: night ? VAPOR.lemon : DONE_STAMP.fill, ink, line: big ? 3 : 2.5, drop: big ? 'l' : [3, 3], dropColor: night ? '#0d0020' : ink, shape: big ? 13 : 8 },
          night
        ),
      }
    : undefined;

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className={cn('justify-center', big ? 'h-[58px] px-[17px]' : 'ml-2 h-[28px] px-2.5', !material.pop && 'rounded-md bg-success')}
      style={[popStyle, style]}
    >
      <Text
        style={material.pop ? [POP_FACE, big ? { fontSize: 32, lineHeight: 38, letterSpacing: -0.9, color: ink } : { fontSize: 14, color: ink }] : undefined}
        className={material.pop ? undefined : cn('font-bold text-success-foreground', big ? 'text-3xl' : 'text-sm')}
      >
        Done
      </Text>
    </Animated.View>
  );
}
