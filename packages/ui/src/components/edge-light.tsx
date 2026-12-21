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
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';
import { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { GlowSvg } from '../primitives/glow-svg';
import { GRAPHITE_GLOW, edgeLineCss, hueSwatch, sectionHue } from '@homeup/core';
import { cn } from '../lib/cn';
import { useStillMotion, useThemeMaterial } from '../theme/theme-provider';
import { useLoop } from '../primitives/use-loop';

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
  /**
   * The card's one light, 0 to 1, for a card drawn in slices: the card
   * ignites it (igniteLight) and every slice reads it, so the card lights as
   * one. Default: this layer lights on its own.
   */
  level?: SharedValue<number>;
}

/** How far below a card's top its light reaches. */
export const EDGE_LIGHT_REACH = E.y + E.ry * E.stop;

const ignition = () => withDelay(GRAPHITE_GLOW.igniteMs, withTiming(1, { duration: GRAPHITE_GLOW.fadeMs, easing: FADE }));

/** Lights a card's shared `level` from dark. */
export function igniteLight(level: SharedValue<number>) {
  level.value = 0;
  level.value = ignition();
}

/**
 * The page's light, 0 to 1, given by a page that rises in on a tab change
 * (the theme kit's page 'rise'): it goes dark as the page lands and ignites
 * again (GRAPHITE_GLOW.igniteMs, fadeMs), as the mock's `light(to)` does.
 * Every edge light on the page wears it on top of its own.
 */
export const PageLightContext = React.createContext<SharedValue<number> | null>(null);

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
  if ((props.top ?? 0) >= EDGE_LIGHT_REACH) return null;
  return <EdgeLightLayer {...props} />;
}

let nextId = 0;

function EdgeLightLayer({ sectionId, className, breathe, top = 0, level }: EdgeLightProps) {
  const hue = useEdgeHue(sectionId);
  const still = useStillMotion();
  const [id] = React.useState(() => `edge-light-${nextId++}`);
  const own = useSharedValue(still ? 1 : 0);
  const opacity = level ?? own;
  const page = React.useContext(PageLightContext);
  const breathes = breathe === true && !level && !still;
  React.useEffect(() => {
    // The card lights it; a breathing light is lit by its loop below.
    if (level || breathes) return;
    if (still) {
      opacity.value = 1;
      return;
    }
    opacity.value = 0;
    opacity.value = ignition();
    return () => cancelAnimation(opacity);
  }, [still, breathes, opacity, level]);
  // Graphite's breathe: ignite, then low and back to full, held while the page is out of sight.
  useLoop(opacity, {
    enabled: breathes,
    from: 1,
    cycle: () => {
      const half = GRAPHITE_GLOW.breatheMs / 2;
      return withSequence(withTiming(GRAPHITE_GLOW.breatheLow, { duration: half, easing: BREATHE }), withTiming(1, { duration: half, easing: BREATHE }));
    },
    lead: (loop) => {
      opacity.value = 0;
      return withSequence(ignition(), loop);
    },
  });
  const fade = useAnimatedStyle(() => ({ opacity: opacity.value * (page ? page.value : 1) }));
  const line = React.useMemo(
    () => ({ position: 'absolute' as const, left: L.left, right: `${L.rightPct * 100}%` as const, top: 0, height: 1, opacity: L.opacity, experimental_backgroundImage: edgeLineCss(hue) }),
    [hue]
  );
  return (
    <View pointerEvents="none" className={cn('absolute inset-0 overflow-hidden', className)}>
      <Animated.View style={[StyleSheet.absoluteFill, fade]}>
        <GlowSvg width={E.x + E.rx} height={E.y + E.ry} style={[styles.corner, top ? { top: -top } : null]}>
          <Defs>
            <RadialGradient id={id} cx={E.x} cy={E.y} rx={E.rx} ry={E.ry} gradientUnits="userSpaceOnUse">
              <Stop offset={0} stopColor={hue} stopOpacity={E.alpha} />
              <Stop offset={E.stop} stopColor={hue} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect x={0} y={0} width={E.x + E.rx} height={E.y + E.ry} fill={`url(#${id})`} />
        </GlowSvg>
        {top === 0 && <View style={line} />}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({ corner: { position: 'absolute', left: 0, top: 0 } });
