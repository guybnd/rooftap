// Pop graffiti (pick page "Texture and graffiti", graffiti A, HOUP-889): the
// website's margin doodles on the ground behind every page, in the page's
// colours. Shapes and spots are core data (pop-graffiti.ts), the same the web
// draws. One layer on the tab ground (TabGround), drawn once per page and
// screen size: nothing on it moves or redraws on scroll, and no row draws its
// own.
//
// On a page switch the new page's doodles draw in (pick page "Graffiti draws
// in", style C, 2026-12-20): a marker swipe uncovers each one in the
// direction you moved, top first, starting at the tap so they are drawn
// before the new stickers land, while the old page's doodles fade out
// (core POP_GRAFFITI_IN). Each doodle sits in a clip window that slides in
// while the picture inside slides back the same distance, so it holds still.
// Only transforms and one opacity move, on the UI thread from one clock: no JS
// per frame, and no doodle picture redraws.
import * as React from 'react';
import { useWindowDimensions, View } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, G, Path } from 'react-native-svg';
import {
  POP_GRAFFITI_BOX,
  POP_GRAFFITI_IN,
  popGraffitiByTop,
  popGraffitiColors,
  popGraffitiInMs,
  popGraffitiPlacements,
  popGraffitiReveal,
  popGraffitiShape,
  sectionHue,
  useNavSpeed,
  usePopGraffiti,
  type GraffitiColors,
  type GraffitiPart,
  type GraffitiPlacement,
} from '@homeup/core';
import { useStillMotion, useThemeMaterial } from '../theme/theme-provider';

function Parts({ parts, colors }: { parts: readonly GraffitiPart[]; colors: GraffitiColors }) {
  return (
    <>
      {parts.map((p, i) =>
        'd' in p ? (
          <Path key={i} d={p.d} stroke={colors[p.stroke]} strokeWidth={p.width} opacity={p.opacity} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        ) : (
          <Circle
            key={i}
            cx={p.cx}
            cy={p.cy}
            r={p.r}
            fill={colors[p.fill]}
            stroke={p.stroke ? colors[p.stroke] : undefined}
            strokeWidth={p.width}
            opacity={p.opacity}
          />
        )
      )}
    </>
  );
}

/** Whether this device draws graffiti now: a graffiti theme and the Appearance switch on. */
export function useGraffitiOn(): boolean {
  const material = useThemeMaterial();
  const on = usePopGraffiti();
  return on && material.graffiti;
}

const doodleHeight = (s: GraffitiPlacement) => (s.size * POP_GRAFFITI_BOX.h) / POP_GRAFFITI_BOX.w;

function DoodlePicture({ spot, colors }: { spot: GraffitiPlacement; colors: GraffitiColors }) {
  return (
    <Svg width={spot.size} height={doodleHeight(spot)} viewBox={`0 0 ${POP_GRAFFITI_BOX.w} ${POP_GRAFFITI_BOX.h}`}>
      <G>
        <Parts parts={popGraffitiShape(spot.side, spot.shape)} colors={colors} />
      </G>
    </Svg>
  );
}

/** One doodle under the swipe: the window slides in from `dir`'s side, the picture slides back. */
function SwipedDoodle({ spot, index, colors, clock, dir }: { spot: GraffitiPlacement; index: number; colors: GraffitiColors; clock: SharedValue<number>; dir: 1 | -1 }) {
  const w = spot.size;
  const rotate = `${spot.rot}deg`;
  const windowStyle = useAnimatedStyle(() => ({
    transform: [{ rotate }, { translateX: -dir * w * (1 - popGraffitiReveal(index, clock.value)) }],
  }));
  const pictureStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: dir * w * (1 - popGraffitiReveal(index, clock.value)) }],
  }));
  return (
    <Animated.View testID="graffiti-doodle" style={[{ position: 'absolute', left: spot.x, top: spot.y, width: w, height: doodleHeight(spot), overflow: 'hidden' }, windowStyle]}>
      <Animated.View style={pictureStyle}>
        <DoodlePicture spot={spot} colors={colors} />
      </Animated.View>
    </Animated.View>
  );
}

interface LayerProps {
  sectionId: string;
  width: number;
  height: number;
  top: number;
  /** How the page's doodles came in: there at once, or swiped in (the layer's own clock). */
  arrive: 'still' | 'in';
  dir: 1 | -1;
  /** The page is leaving: its doodles fade out where they are, mid-swipe or not. */
  fading?: boolean;
  onGone?: () => void;
}

const fill = { position: 'absolute', left: 0, right: 0, bottom: 0 } as const;

function DoodleLayer({ sectionId, width, height, top, arrive, dir, fading = false, onGone }: LayerProps) {
  const colors = popGraffitiColors(sectionHue(sectionId));
  const spots = React.useMemo(() => popGraffitiByTop(popGraffitiPlacements(sectionId, width, height - top)), [sectionId, width, height, top]);
  // One clock per arrival (each switch mounts its own layer), in ms since the tap.
  const clock = useSharedValue(0);
  const opacity = useSharedValue(1);
  React.useEffect(() => {
    if (arrive !== 'in') return;
    const total = popGraffitiInMs(spots.length);
    clock.value = withTiming(total, { duration: total, easing: Easing.linear });
    // Starts once per layer: a new switch mounts a new layer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  React.useEffect(() => {
    if (!fading) return;
    // A layer still swiping in keeps its own clock while it fades, so nothing jumps.
    opacity.value = withTiming(0, { duration: POP_GRAFFITI_IN.outMs, easing: Easing.in(Easing.quad) }, (done) => {
      if (done && onGone) runOnJS(onGone)();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fading]);
  const fade = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View pointerEvents="none" style={[fill, { top, overflow: 'hidden' }, fade]}>
      {spots.map((s, i) =>
        arrive === 'in' ? (
          <SwipedDoodle key={i} spot={s} index={i} colors={colors} clock={clock} dir={dir} />
        ) : (
          <View key={i} testID="graffiti-doodle" style={{ position: 'absolute', left: s.x, top: s.y, transform: [{ rotate: `${s.rot}deg` }] }}>
            <DoodlePicture spot={s} colors={colors} />
          </View>
        )
      )}
    </Animated.View>
  );
}

/** One page's doodles on screen: the page, how they came in, and which arrival this is. */
interface Arrival {
  section: string;
  arrive: 'still' | 'in';
  dir: 1 | -1;
  /** Counts switches: each arrival is its own layer (React key) with its own clock, kept as it fades. */
  n: number;
}

interface Shown {
  current: Arrival | null;
  /** The page whose doodles are fading out, if any, under the key it arrived with. */
  leaving: Arrival | null;
  /** Where the glow sits for the current page (tab order), to tell which way the next switch goes. */
  driftX: number;
}

/**
 * The doodles of the page `sectionId` names, filling the screen behind its
 * content. `driftX` is the page's place along the tab bar (core glowDriftX),
 * so the swipe runs the way the page moved.
 */
export const PageGraffiti = React.memo(function PageGraffiti({ sectionId, driftX = 0 }: { sectionId: string | null; driftX?: number }) {
  const on = useGraffitiOn();
  const still = useStillMotion();
  const plain = useNavSpeed() === 'plain';
  const { width, height } = useWindowDimensions();
  // The page starts under the status bar (its scrim covers the clock), so the spots do too, as in the mock.
  const top = useSafeAreaInsets().top;
  const [shown, setShown] = React.useState<Shown>(() => ({
    current: sectionId ? { section: sectionId, arrive: 'still', dir: 1, n: 0 } : null,
    leaving: null,
    driftX,
  }));
  // Derived during render, so the new page's first frame already starts its swipe.
  const cur = shown.current;
  if (!on) {
    // Off (another theme, or the Graffiti switch): forget any fade or swipe, so turning it back on shows the page still.
    if (shown.leaving || cur?.arrive === 'in' || (cur?.section ?? null) !== sectionId)
      setShown({ current: sectionId ? { section: sectionId, arrive: 'still', dir: 1, n: (cur?.n ?? 0) + 1 } : null, leaving: null, driftX });
  } else if ((cur?.section ?? null) !== sectionId) {
    const moves = !still && !plain && cur !== null && sectionId !== null;
    const n = (cur?.n ?? 0) + 1;
    setShown({
      current: sectionId ? { section: sectionId, arrive: moves ? 'in' : 'still', dir: driftX < shown.driftX ? -1 : 1, n } : null,
      leaving: moves ? cur : null,
      driftX,
    });
  } else if (shown.driftX !== driftX) {
    // The tab order changed under the same page: keep its place current for the next switch.
    setShown({ ...shown, driftX });
  }
  const onGone = React.useCallback((n: number) => setShown((s) => (s.leaving?.n === n ? { ...s, leaving: null } : s)), []);
  if (!on || !sectionId) return null;
  const layer = { width, height, top };
  const { leaving } = shown;
  return (
    <>
      {leaving && (
        <DoodleLayer key={`layer-${leaving.n}`} sectionId={leaving.section} arrive={leaving.arrive} dir={leaving.dir} fading onGone={() => onGone(leaving.n)} {...layer} />
      )}
      {cur && <DoodleLayer key={`layer-${cur.n}`} sectionId={cur.section} arrive={cur.arrive} dir={cur.dir} {...layer} />}
    </>
  );
});
