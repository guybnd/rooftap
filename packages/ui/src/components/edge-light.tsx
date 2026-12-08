// The edge light (theme kit `glow: 'edge'`, Graphite's pick "Edge light"):
// a card's section hue lights it from its top left corner, with a lit line
// along the top edge. It comes on just after the page arrives and fades in;
// the Now card's light breathes. Every value is core GRAPHITE_GLOW (the
// mock's own). Under any other kit this draws nothing.
//
// It sits under the card's content and clips to the card's corners. Only
// its opacity moves, so it costs no layout.
import * as React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { GRAPHITE_GLOW, edgeLineCss, hueSwatch, sectionHue } from '@homeup/core';
import { cn } from '../lib/cn';
import { useStillMotion, useThemeMaterial } from '../theme/theme-provider';

const E = GRAPHITE_GLOW.ellipse;
const L = GRAPHITE_GLOW.line;
const FADE = Easing.bezier(...GRAPHITE_GLOW.fadeEase);
const BREATHE = Easing.inOut(Easing.ease);

export interface EdgeLightProps {
  /** The section whose hue lights the card (a sections.ts id). */
  sectionId: string;
  /** The card's corners as a class (`rounded-3xl`), so the light clips to them. A card that clips its children already needs none. */
  className?: string;
  /** The Now card's light breathes. */
  breathe?: boolean;
  /**
   * How far below the card's top this layer starts, for a card drawn in
   * slices (GroupCardSlice): the light is drawn shifted up by it, so the
   * slices join into one light. Only the top slice draws the lit line.
   */
  top?: number;
}

/** Whether this theme lights its cards' edges. */
export function useEdgeLight(): boolean {
  return useThemeMaterial().kit.glow === 'edge';
}

/** The hue the edge light wears for a section, in this theme's swatch. */
export function useEdgeHue(sectionId: string): string {
  const material = useThemeMaterial();
  return hueSwatch(sectionHue(sectionId), material.scheme).glyph;
}

export function EdgeLight(props: EdgeLightProps) {
  if (!useEdgeLight()) return null;
  // A slice below the light's reach draws nothing.
  if ((props.top ?? 0) >= E.y + E.ry * E.stop) return null;
  return <EdgeLightLayer {...props} />;
}

let nextId = 0;

function EdgeLightLayer({ sectionId, className, breathe, top = 0 }: EdgeLightProps) {
  const hue = useEdgeHue(sectionId);
  const still = useStillMotion();
  const [id] = React.useState(() => `edge-light-${nextId++}`);
  const opacity = useSharedValue(still ? 1 : 0);
  React.useEffect(() => {
    if (still) {
      opacity.value = 1;
      return;
    }
    const lit = withDelay(GRAPHITE_GLOW.igniteMs, withTiming(1, { duration: GRAPHITE_GLOW.fadeMs, easing: FADE }));
    if (!breathe) {
      opacity.value = lit;
    } else {
      const half = GRAPHITE_GLOW.breatheMs / 2;
      opacity.value = withSequence(
        lit,
        withRepeat(
          withSequence(withTiming(GRAPHITE_GLOW.breatheLow, { duration: half, easing: BREATHE }), withTiming(1, { duration: half, easing: BREATHE })),
          -1
        )
      );
    }
    return () => cancelAnimation(opacity);
  }, [still, breathe, opacity]);
  const fade = useAnimatedStyle(() => ({ opacity: opacity.value }));
  const line = React.useMemo(
    () => ({ position: 'absolute' as const, left: L.left, right: `${L.rightPct * 100}%` as const, top: 0, height: 1, opacity: L.opacity, experimental_backgroundImage: edgeLineCss(hue) }),
    [hue]
  );
  return (
    <View pointerEvents="none" className={cn('absolute inset-0 overflow-hidden', className)}>
      <Animated.View style={[StyleSheet.absoluteFill, fade]}>
        <Svg width={E.x + E.rx} height={E.y + E.ry} style={[styles.corner, top ? { top: -top } : null]}>
          <Defs>
            <RadialGradient id={id} cx={E.x} cy={E.y} rx={E.rx} ry={E.ry} gradientUnits="userSpaceOnUse">
              <Stop offset={0} stopColor={hue} stopOpacity={E.alpha} />
              <Stop offset={E.stop} stopColor={hue} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect x={0} y={0} width={E.x + E.rx} height={E.y + E.ry} fill={`url(#${id})`} />
        </Svg>
        {top === 0 && <View style={line} />}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({ corner: { position: 'absolute', left: 0, top: 0 } });
