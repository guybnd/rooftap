// Pop (Hearth section 10.5): a real marker mark behind a number, a label or
// the picked tab. Two or three crisp strokes from core popMarker, seeded so
// each spot keeps its own lengths and slant, drawn at ~86% so overlaps go
// darker. Sits absolutely behind its text, a little bigger than it, and
// never outside its box (the caller pads the label so the stroke fits).
import * as React from 'react';
import { View, type TextStyle, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { POP_LABEL_STROKE, POP_PEN_LINE_MS, POP_PEN_STAGGER_MS, popMarker } from '@homeup/core';
import { useStillMotion, useThemeMaterial } from '../theme/theme-provider';
import { usePopPage } from '../theme/sketch';
import { cacheByLook } from '../lib/key-cache';

export interface PopMarkerProps {
  /** One colour, or one per line (Vapor's hard bands, drawn opaque). */
  color: string | readonly string[];
  seed: number;
  lines?: 2 | 3;
  tight?: boolean;
  /** Where the mark sits inside its parent (absolute insets). */
  inset?: Pick<ViewStyle, 'top' | 'right' | 'bottom' | 'left'>;
  /** Degrees of tilt. */
  tilt?: number;
  /** Pen the lines in one at a time, alternating direction (the bottom bar's picked tab). */
  penIn?: boolean;
  /** A label: one solid organic stroke (audit pick "tags" D), not bands. */
  solid?: boolean;
}

function lineColor(color: string | readonly string[], i: number): string {
  return typeof color === 'string' ? color : color[Math.min(i, color.length - 1)];
}

export function PopMarker({ color, seed, lines = 2, tight = true, inset = { top: 0, right: 0, bottom: 0, left: 0 }, tilt = -1, penIn = false, solid = false }: PopMarkerProps) {
  const mark = React.useMemo(
    () => (solid ? { viewBox: POP_LABEL_STROKE.viewBox, paths: [POP_LABEL_STROKE.path] } : popMarker(seed, lines, 40, tight)),
    [seed, lines, tight, solid]
  );
  const still = useStillMotion();
  const box: ViewStyle = { position: 'absolute', ...inset, transform: [{ rotate: `${tilt}deg` }] };
  if (!penIn || still) {
    // The drawing is the box itself: one native view per mark, not a view around it (react-native-svg fills an absolute box by its insets).
    return (
      <Svg pointerEvents="none" style={box} viewBox={mark.viewBox} preserveAspectRatio="none">
        {mark.paths.map((d, i) => (
          <Path key={i} d={d} fill={lineColor(color, i)} fillOpacity={typeof color === 'string' ? 0.86 : 1} />
        ))}
      </Svg>
    );
  }
  return (
    <View pointerEvents="none" style={box}>
      {mark.paths.map((d, i) => (
        <PenLine key={i} index={i} d={d} viewBox={mark.viewBox} color={lineColor(color, i)} />
      ))}
    </View>
  );
}

/** One stroke, revealed by a clip that grows from the left, then the right, then the left. */
function PenLine({ index, d, viewBox, color }: { index: number; d: string; viewBox: string; color: string }) {
  const reveal = useSharedValue(0);
  const [width, setWidth] = React.useState(0);
  React.useEffect(() => {
    reveal.value = withDelay(index * POP_PEN_STAGGER_MS, withTiming(1, { duration: POP_PEN_LINE_MS, easing: Easing.linear }));
  }, [index, reveal]);
  const fromRight = index % 2 === 1;
  const clip = useAnimatedStyle(() => ({ width: reveal.value * width }));
  return (
    <View
      style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: fromRight ? 'flex-end' : 'flex-start' }}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
    >
      <Animated.View style={[{ height: '100%', overflow: 'hidden', alignItems: fromRight ? 'flex-end' : 'flex-start' }, clip]}>
        <Svg width={width} height="100%" viewBox={viewBox} preserveAspectRatio="none">
          <Path d={d} fill={color} fillOpacity={0.86} />
        </Svg>
      </Animated.View>
    </View>
  );
}

/** Inside a dark look's PopHeroMark: the glow the hero Text paints (text.tsx). */
export const PopHeroGlowContext = React.createContext<TextStyle | null>(null);
/** A dark look's big number: its own colour, on a hard drop (no marker block). */
export const popHeroGlow = cacheByLook((look): TextStyle | null =>
  look.blocks ? { color: look.blocks[look.fixed.hero], textShadowColor: look.blocks[look.fixed.heroDrop], textShadowOffset: { width: 3, height: 3 }, textShadowRadius: 0.1 } : null
);

/**
 * A hero number that isn't a HeroLede (the Costs month total): under Pop it
 * gets the same accent marker behind it; other themes render it as is.
 */
export function PopHeroMark({ children, seed = 5 }: { children: React.ReactNode; seed?: number }) {
  const material = useThemeMaterial();
  const page = usePopPage();
  if (!material.pop) return <>{children}</>;
  // Night: no marker block (audit pick "hero" B); the number glows yellow
  // with a hard pink drop, through PopHeroGlow for its Text.
  if (page.look.dark) return <PopHeroGlowContext.Provider value={popHeroGlow(page.look)}>{children}</PopHeroGlowContext.Provider>;
  return (
    <View>
      <PopMarker color={page.tints.markHero} seed={seed} lines={3} tight={false} inset={{ top: '6%', bottom: 0, left: -10, right: -10 }} tilt={-1.5} />
      {children}
    </View>
  );
}
