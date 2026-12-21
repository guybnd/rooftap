// The Rooftap mark, "Chunky roof" (core ROOFTAP_MARK, ROOFTAP_CHUNKY).
// RooftapMark draws it in one colour, currentColor, so a text-* class sets
// it; `drop` adds the hard ink drop the roof (+) button wears under Pop.
// RooftapTile is the app icon in small: the coral roof outlined in ink, the
// ink dot with its lime centre, on the yellow tile. It is how Rooftap shows
// up in its own chat. Web twin:
// apps/web/src/components/brand/rooftap-mark.tsx.
import * as React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, Path, RadialGradient, Stop } from 'react-native-svg';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { cssInterop } from 'nativewind';
import { HELPER_MARK, ROOFTAP_CHUNKY, ROOFTAP_INK, ROOFTAP_MARK, ROOFTAP_MARK_DROP, ROOFTAP_SPECTRUM, ROOFTAP_TILE, hueSwatch, sectionHue } from '@homeup/core';
import { GlowSvg, useLoop, useStillMotion, useThemeMaterial } from '@homeup/ui';

cssInterop(Svg, { className: { target: 'style', nativeStyleToProp: { color: true } } });

export function RooftapMark({ size = 24, className, drop = false }: { size?: number; className?: string; drop?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox={ROOFTAP_MARK.viewBox} className={className} style={{ overflow: 'visible' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {drop && (
        <G transform={`translate(${ROOFTAP_MARK_DROP.dx} ${ROOFTAP_MARK_DROP.dy})`}>
          <Path d={ROOFTAP_MARK.roof} fill="none" stroke={ROOFTAP_INK} strokeWidth={ROOFTAP_MARK.roofStroke} strokeLinecap="round" strokeLinejoin="round" />
          <Circle cx={ROOFTAP_MARK.dot.cx} cy={ROOFTAP_MARK.dot.cy} r={ROOFTAP_MARK.dot.r} fill={ROOFTAP_INK} />
        </G>
      )}
      <Path d={ROOFTAP_MARK.roof} fill="none" stroke="currentColor" strokeWidth={ROOFTAP_MARK.roofStroke} strokeLinecap="round" strokeLinejoin="round" />
      <Circle cx={ROOFTAP_MARK.dot.cx} cy={ROOFTAP_MARK.dot.cy} r={ROOFTAP_MARK.dot.r} fill="currentColor" />
    </Svg>
  );
}

/**
 * The mark as a section glyph, shaped like a lucide icon (size, color,
 * className) so the tab bar, section lists and leading tiles can draw it
 * wherever they draw a section's icon (section-icons.ts `rooftap`).
 */
export function RooftapGlyph({ size = 24, color, className }: { size?: number; color?: string; className?: string; strokeWidth?: number }) {
  return (
    <Svg width={size} height={size} viewBox={ROOFTAP_MARK.viewBox} color={color} className={className} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path d={ROOFTAP_MARK.roof} fill="none" stroke="currentColor" strokeWidth={ROOFTAP_MARK.roofStroke * 0.85} strokeLinecap="round" strokeLinejoin="round" />
      <Circle cx={ROOFTAP_MARK.dot.cx} cy={ROOFTAP_MARK.dot.cy} r={ROOFTAP_MARK.dot.r} fill="currentColor" />
    </Svg>
  );
}

/**
 * The Chunky roof alone, in the app icon's colours: the coral roof outlined
 * in ink with its hard ink drop, and the ink dot with its lime centre. The
 * Pop roof (+) button sets it on the yellow tile colour.
 */
export function RooftapChunkyMark({ size = 28 }: { size?: number }) {
  const round = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return (
    <Svg width={size} height={size} viewBox={C.viewBox} style={{ overflow: 'visible' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <G transform={`translate(${C.shadow.dx} ${C.shadow.dy})`}>
        <Path d={C.roof} {...round} stroke={ROOFTAP_INK} strokeWidth={C.outline} />
        <Circle cx={C.dot.cx} cy={C.dot.cy} r={C.dot.r} fill={ROOFTAP_INK} />
      </G>
      <Path d={C.roof} {...round} stroke={ROOFTAP_INK} strokeWidth={C.outline} />
      <Path d={C.roof} {...round} stroke={C.roofColor} strokeWidth={C.fill} />
      <Circle cx={C.dot.cx} cy={C.dot.cy} r={C.dot.r} fill={ROOFTAP_INK} />
      <Circle cx={C.dot.cx} cy={C.dot.cy} r={C.eye} fill={C.dotColor} />
    </Svg>
  );
}

const TILE = { sm: { box: 28, radius: 9, mark: 22 }, md: { box: 36, radius: 11, mark: 28 }, xl: { box: 56, radius: 17, mark: 44 } } as const;
const C = ROOFTAP_CHUNKY;
// The chunky viewBox, so the dot can be placed as a view over the roof.
const [VBX, VBY, VBS] = C.viewBox.split(' ').map(Number);

/**
 * Rooftap's avatar: the app icon in small. `working` makes the tap dot hop
 * over the roof while Rooftap is thinking (the dot is a view of its own, so
 * only a transform animates; reduced motion keeps it still).
 */
export function RooftapTile({ size = 'md', working = false }: { size?: keyof typeof TILE; working?: boolean }) {
  const t = TILE[size];
  const scale = t.mark / VBS;
  const dot = C.dot.r * 2 * scale;
  const eye = C.eye * 2 * scale;
  const inset = (t.box - t.mark) / 2;
  const hop = useHop(working);
  const dotStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -hop.value * t.mark * 0.3 }] }));
  const round = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: t.box, height: t.box, borderRadius: t.radius, backgroundColor: ROOFTAP_TILE, borderWidth: 1.5, borderColor: ROOFTAP_INK }}
    >
      <Svg width={t.mark} height={t.mark} viewBox={C.viewBox} style={{ position: 'absolute', left: inset - 1.5, top: inset - 1.5 }}>
        <G transform={`translate(${C.shadow.dx} ${C.shadow.dy})`}>
          <Path d={C.roof} {...round} stroke={ROOFTAP_INK} strokeWidth={C.outline} />
          <Circle cx={C.dot.cx} cy={C.dot.cy} r={C.dot.r} fill={ROOFTAP_INK} />
        </G>
        <Path d={C.roof} {...round} stroke={ROOFTAP_INK} strokeWidth={C.outline} />
        <Path d={C.roof} {...round} stroke={C.roofColor} strokeWidth={C.fill} />
      </Svg>
      <Animated.View
        style={[
          {
            position: 'absolute',
            width: dot,
            height: dot,
            borderRadius: dot / 2,
            backgroundColor: ROOFTAP_INK,
            alignItems: 'center',
            justifyContent: 'center',
            left: inset - 1.5 + (C.dot.cx - VBX) * scale - dot / 2,
            top: inset - 1.5 + (C.dot.cy - VBY) * scale - dot / 2,
          },
          dotStyle,
        ]}
      >
        <View style={{ width: eye, height: eye, borderRadius: eye / 2, backgroundColor: C.dotColor }} />
      </Animated.View>
    </View>
  );
}

/** The hop a working mark makes: up and back, over and over, until it rests. */
function useHop(working: boolean) {
  const still = useStillMotion();
  const hop = useSharedValue(0);
  useLoop(hop, {
    enabled: working && !still,
    from: 0,
    cycle: () =>
      withSequence(
        withTiming(1, { duration: 420, easing: Easing.bezier(0.33, 0, 0.67, 1) }),
        withTiming(0, { duration: 420, easing: Easing.bezier(0.33, 0, 0.2, 1) })
      ),
    rest: () => {
      cancelAnimation(hop);
      hop.value = withTiming(0, { duration: 150 });
    },
  });
  return hop;
}

/**
 * A module helper's avatar ("Under the roof", core HELPER_MARK): the
 * spectrum roof over the helper's module icon in its module's colour, with
 * no tile. `working` makes the icon hop under the roof while it thinks.
 */
export function HelperMark({
  helper,
  Icon,
  size = 36,
  working = false,
}: {
  helper: string;
  Icon: React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;
  size?: number;
  working?: boolean;
}) {
  const material = useThemeMaterial();
  const color = hueSwatch(sectionHue(helper), material.scheme).glyph;
  const hop = useHop(working);
  const icon = size * HELPER_MARK.icon.size;
  const iconStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -hop.value * size * 0.12 }] }));
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox={HELPER_MARK.viewBox} style={{ position: 'absolute', left: 0, top: 0 }}>
        {/* The Chunky roof's colours: a coral roof outlined in ink. */}
        <Path d={HELPER_MARK.roof} fill="none" stroke={ROOFTAP_INK} strokeWidth={HELPER_MARK.roofStroke + 6} strokeLinecap="round" strokeLinejoin="round" />
        <Path d={HELPER_MARK.roof} fill="none" stroke={C.roofColor} strokeWidth={HELPER_MARK.roofStroke} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
      <Animated.View style={[{ position: 'absolute', left: size * HELPER_MARK.icon.x, top: size * HELPER_MARK.icon.y }, iconStyle]}>
        <Icon size={icon} color={color} strokeWidth={2.4} />
      </Animated.View>
    </View>
  );
}

/** Where the glow's three washes sit, as [spectrum index, centre x share]. */
const GLOW = [
  [0, 0.3],
  [3, 0.5],
  [4, 0.7],
] as const;

/**
 * The first-run lede (Hearth §13.12): the app icon at full tile size over a
 * soft wash of the roof's spectrum, for the sign-in, server and
 * no-household screens. Still: no motion of its own.
 */
export function RooftapHero() {
  const id = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const w = 200;
  const h = 120;
  return (
    <View className="items-center justify-center self-center" style={{ width: w, height: h }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <GlowSvg width={w} height={h} style={{ position: 'absolute', left: 0, top: 0 }}>
        <Defs>
          {/* In user space, not the ellipse's own box: react-native-svg on Android gave these
              ellipses an empty box, so the radius came out 0 and the app crashed (HOUP-1004). */}
          {GLOW.map(([c, x]) => (
            <RadialGradient key={c} id={`glow${id}${c}`} cx={w * x} cy={h / 2} rx={w * 0.32} ry={h * 0.48} gradientUnits="userSpaceOnUse">
              <Stop offset="0" stopColor={ROOFTAP_SPECTRUM[c]} stopOpacity={0.32} />
              <Stop offset="1" stopColor={ROOFTAP_SPECTRUM[c]} stopOpacity={0} />
            </RadialGradient>
          ))}
        </Defs>
        {GLOW.map(([c, x]) => (
          <Ellipse key={c} cx={w * x} cy={h / 2} rx={w * 0.32} ry={h * 0.48} fill={`url(#glow${id}${c})`} />
        ))}
      </GlowSvg>
      <RooftapTile size="xl" />
    </View>
  );
}
