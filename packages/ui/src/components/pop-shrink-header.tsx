// Pop motion, round 2 "header" (Guy picked A, 2026-12-07): a page's big
// header shrinks into a slim bar as the page scrolls, and the bar stays at
// the top. The numbers and paths are core pop-header.ts (a port of the picked
// mock); this is the phone's view of them, on the UI thread, tied to the
// scroll with no spring. Web twin: apps/web/src/components/pop-shrink-header.tsx.
//
// Use: wrap the header in <PopShrinkHeader scrollY={...}> as the first child of
// the page's scroll content, and wrap each part that moves in
// <PopShrinkPart part="num" | "label" | "sky" | "meter" | "chips" | "fade">.
// The header pins itself (it moves down with the scroll), and its ground
// shrinks from the whole header to the bar, so the page scrolls away under it.
// The header's own row and column Views should be pointerEvents="box-none":
// the header keeps its full height while folded, and a plain View in it would
// take the taps meant for the page under the bar.
import * as React from 'react';
import { Pressable, View, useWindowDimensions, type LayoutChangeEvent, type ViewProps } from 'react-native';
import Animated, { measure, useAnimatedReaction, useAnimatedRef, useAnimatedStyle, useDerivedValue, useSharedValue, runOnJS, runOnUI, type AnimatedRef, type SharedValue } from 'react-native-reanimated';
import { popStageScale } from '../primitives/pop-stage';
import {
  GRAPHITE_HEADER,
  GRAPHITE_SKY_CHART,
  graphiteHeaderBarBottom,
  graphiteHeaderLabelWiden,
  graphiteHeaderMove,
  POP_HEADER,
  POP_HEADER_BAND,
  POP_INK,
  popBandChrome,
  VAPOR,
  popHeaderBarBottom,
  popHeaderCorrection,
  popHeaderLabelBeside,
  popBandLabelWiden,
  popHeaderLabelWiden,
  popSkyChartWidth,
  POP_SKY_CHART,
  popHeaderLineOpacity,
  popHeaderGroundFill,
  popHeaderBandMove,
  popHeaderMove,
  popHeaderProgress,
  popPage,
  popTints,
  sectionHue,
  type PopHeaderPart,
  type PopSkyChartLook,
} from '@homeup/core';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useThemeMaterial } from '../theme/theme-provider';
import { KitGround } from './kit-ground';
import { useGraffitiOn } from './page-graffiti';
import * as haptics from '../lib/haptics';

interface ShrinkState {
  /** The header's view, to measure parts against. */
  host: React.RefObject<View | null>;
  /** How far the header is folded, 0 to 1. */
  progress: SharedValue<number>;
  /** The status bar's foot in the header's px (negative: above the header). */
  statusBottom: number;
  /** Bumped when the header's layout changes, so every part measures again. */
  layoutTick: number;
  /** Folding at all (Pop, and the page asked for it). Off, the parts sit still. */
  on: boolean;
  /** The count's width at rest: the label keeps the mock's gap to a count wider than the mock's one digit. */
  numWidth: SharedValue<number>;
  /** The count's width at rest, on JS (the sky chart's room). */
  noteNumWidth: (width: number) => void;
  /** The label's width at rest: a band header label wider than the F1 mock's narrows the folded chart (HOUP-883). */
  noteLabelWidth: (width: number) => void;
  /** The folded bar's weather chart width (core popSkyChartWidth). */
  skyChartWidth: number;
  /** Graphite's head (theme kit head 'number', HOUP-760): parts go in a straight line to the Graphite bar. */
  graphite: boolean;
  /** The folded chart's look for this theme. */
  skyLook: PopSkyChartLook;
  /** Graphite: the header's width, the count's place at rest and the font sizes of the count and label. */
  hostW: SharedValue<number>;
  numX: SharedValue<number>;
  numY: SharedValue<number>;
  numH: SharedValue<number>;
  numPx: SharedValue<number>;
  labelPx: SharedValue<number>;
  noteNumPx: (px: number) => void;
  /** The sky band's weather (part bandSky): its place at rest and its correction, for the band's own box (PopShrinkBandChrome). */
  bandSky: SharedValue<{ x: number; y: number; width: number; height: number; fixX: number; fixY: number }>;
  /** The sky band header (pick B, fold F1): parts go in straight lines (core popHeaderBandMove). */
  band: boolean;
}

const ShrinkContext = React.createContext<ShrinkState | null>(null);

export interface PopShrinkHeaderProps extends ViewProps {
  /** The page's scroll offset, updated on the UI thread. */
  scrollY: SharedValue<number>;
  /** How far below the status bar's foot the header starts (the page's top padding under the inset). */
  belowStatusPx: number;
  /** The section whose ground the bar wears. */
  sectionId?: string;
  /** Off: the header scrolls away with the page, as before. */
  enabled?: boolean;
  /**
   * A press anywhere on the folded bar (HOUP-750, Guy: "Pressing on the top bar should just bring us up to
   * the top no matter where i press"): the page scrolls back to its top. Past half folded, the bar takes
   * every touch on it.
   */
  onBarPress?: () => void;
  /**
   * A still mark at the top of the page's viewport, outside the scroll (HOUP-758). With it the header checks the
   * page's real offset when no scroll event told it; without it scrollY is taken as it comes.
   */
  pageTopRef?: AnimatedRef<View>;
  /** The Pop sky band header (Guy's pick B, fold F1, HOUP-842): its parts fold in straight lines. */
  band?: boolean;
}

/** A page header that folds into a bar on scroll (Pop). Off, it holds still and scrolls with the page. */
export function PopShrinkHeader({ scrollY, belowStatusPx, sectionId = 'home', enabled = true, onBarPress, pageTopRef, band = false, children, onLayout, style, ...props }: PopShrinkHeaderProps) {
  const material = useThemeMaterial();
  const host = React.useRef<View>(null);
  const height = useSharedValue(0);
  const numWidth = useSharedValue(0);
  const hostW = useSharedValue(0);
  const numX = useSharedValue(0);
  const numY = useSharedValue(0);
  const numH = useSharedValue(0);
  const numPx = useSharedValue(0);
  const labelPx = useSharedValue(0);
  const bandSky = useSharedValue({ x: 0, y: 0, width: 0, height: 0, fixX: 0, fixY: 0 });
  const [numPxJS, noteNumPx] = React.useState(0);
  const [layoutTick, setLayoutTick] = React.useState(0);
  // How far the page's padding sits the header in from the screen's sides (the ground runs edge to edge).
  const [sidePx, setSidePx] = React.useState(0);
  const [hostWidth, setHostWidth] = React.useState(0);
  const [numWidthJS, noteNumWidth] = React.useState(0);
  const [labelWidthJS, noteLabelWidth] = React.useState(0);
  // Graphite (HOUP-760) folds its own head the same way, onto the Graphite mock's bar.
  const graphite = !material.pop && material.kit.head === 'number';
  const skyLook = graphite ? GRAPHITE_SKY_CHART : POP_SKY_CHART;
  const skyChartWidth = graphite
    ? popSkyChartWidth(hostWidth, graphiteHeaderLabelWiden(numWidthJS, numPxJS), GRAPHITE_SKY_CHART)
    : popSkyChartWidth(hostWidth, popHeaderLabelWiden(numWidthJS, numPxJS) + (band ? popBandLabelWiden(labelWidthJS) : 0));
  const statusBottom = -belowStatusPx;
  const barBottom = graphite ? graphiteHeaderBarBottom(statusBottom) : popHeaderBarBottom(statusBottom);
  const on = enabled && (material.pop || graphite);
  const night = material.scheme === 'dark';
  const ground = popTints(popPage(sectionHue(sectionId), night)).ground;
  // The mock's p: the scroll over the header's height less the bar.
  const progress = useDerivedValue(() => (on ? popHeaderProgress(scrollY.value, height.value - barBottom) : 0));

  // The bar takes presses once the header is more than half folded: one React render at the crossing.
  const [folded, setFolded] = React.useState(false);
  const pressable = !!onBarPress;
  useAnimatedReaction(
    () => progress.value > POP_HEADER_BAR_PRESS_AT,
    (now, was) => {
      if (now !== was && pressable) runOnJS(setFolded)(now);
    },
    [pressable],
  );
  const pressBar = React.useCallback(() => {
    haptics.tick();
    onBarPress?.();
  }, [onBarPress]);

  const handleLayout = React.useCallback(
    (e: LayoutChangeEvent) => {
      height.value = e.nativeEvent.layout.height;
      setSidePx(e.nativeEvent.layout.x);
      setHostWidth(e.nativeEvent.layout.width);
      hostW.value = e.nativeEvent.layout.width;
      setLayoutTick((n) => n + 1);
      onLayout?.(e);
    },
    [height, hostW, onLayout],
  );

  // The page's real offset, read from where the content sits on screen. Some scrolls send no event (the
  // keyboard-aware page putting itself back after a field's keyboard, Android clamping the offset when the
  // content gets shorter), and a stale scrollY drew the bar over the middle of the page. Twice a second, once the
  // page is still, the check measures an anchor at the content's top and a mark at the top of the page's
  // viewport (`pageTopRef`, outside the scroll) in one go: the gap between them is the real offset, and a drift
  // from scrollY is written back. Both come from the same snapshot, so nothing is learnt and kept: an earlier
  // version learnt the anchor's place during scrolls, where measure() lags the newest offset, and after a fling
  // it pinned the bar up to 70 dp low (HOUP-758). A write needs two checks in a row to agree, so a lagging
  // snapshot right after a scroll never wins over an exact scroll event. A JS timer starts each check, so the
  // UI thread is not kept awake every frame. No check runs while, or just after, a sheet that grew out of a
  // sticker scales the page (the measure then includes that scale).
  const anchor = useAnimatedRef<View>();
  const movedAt = useSharedValue(0);
  const stagedAt = useSharedValue(0);
  const lastReal = useSharedValue<number | null>(null);
  useAnimatedReaction(
    () => scrollY.value,
    () => {
      if (!on) return;
      movedAt.value = Date.now();
      lastReal.value = null;
    },
    [on],
  );
  React.useEffect(() => {
    if (!on || !pageTopRef) return;
    // Fresh each time the header starts folding (a lens closing): nothing kept from before counts as agreement.
    runOnUI(() => {
      'worklet';
      lastReal.value = null;
      movedAt.value = Date.now();
    })();
    const check = () => {
      'worklet';
      const now = Date.now();
      if (popStageScale.value !== 1) {
        stagedAt.value = now;
        lastReal.value = null;
        return;
      }
      if (now - movedAt.value < 400 || now - stagedAt.value < 400 || scrollY.value < 0) return;
      const top = measure(pageTopRef);
      const m = measure(anchor);
      if (!top || !m) return;
      const real = Math.max(0, top.pageY - m.pageY);
      const agreed = lastReal.value !== null && Math.abs(real - lastReal.value) <= 1;
      lastReal.value = real;
      if (agreed && Math.abs(real - scrollY.value) > 2) scrollY.value = real;
    };
    const timer = setInterval(() => runOnUI(check)(), 500);
    return () => clearInterval(timer);
  }, [on, pageTopRef, anchor, movedAt, stagedAt, lastReal, scrollY]);

  // The mock's header is sticky: it holds still at the top while the page under it scrolls.
  const pin = useAnimatedStyle(() => {
    if (!on) return { transform: [{ translateY: 0 }] };
    return { transform: [{ translateY: Math.max(0, scrollY.value) }] };
  });
  // The ground shrinks from the whole header to the bar, so its foot stays on the top of the page under it.
  // It starts at the status bar's foot: the status scrim covers the clock above it.
  // The ground reaches up behind the status bar too (the mocks' bars cover it): the page scrolled on under it before (HOUP-760 film).
  const statusPx = useSafeAreaInsets().top;
  const windowH = useWindowDimensions().height;
  const groundStyle = useAnimatedStyle(() => ({ height: statusPx + belowStatusPx + height.value - (height.value - barBottom) * progress.value }));
  const lineStyle = useAnimatedStyle(() => ({ opacity: popHeaderLineOpacity(progress.value) }));
  // Pop graffiti (HOUP-889): at rest the ground lets the page's doodles show; it fills in as the header folds (as on the web).
  const graffiti = useGraffitiOn() && !graphite;
  const fillStyle = useAnimatedStyle(() => ({ opacity: popHeaderGroundFill(progress.value) }));

  const state = React.useMemo<ShrinkState>(
    () => ({ host, progress, statusBottom, layoutTick, on, numWidth, noteNumWidth, noteLabelWidth, skyChartWidth, graphite, skyLook, hostW, numX, numY, numH, numPx, labelPx, noteNumPx, bandSky, band }),
    [progress, statusBottom, layoutTick, on, numWidth, skyChartWidth, graphite, skyLook, hostW, numX, numY, numH, numPx, labelPx, bandSky, band],
  );

  // The same views whether it folds or not, so turning it on (the weather loads after the first paint) remounts nothing.
  return (
    <ShrinkContext.Provider value={state}>
      <Animated.View ref={host} onLayout={handleLayout} pointerEvents="box-none" style={[style, on ? { zIndex: 10 } : null, pin]} {...props}>
        {/* The ground under the header, from the top of the screen: it hides the page that scrolls under the bar. */}
        {on ? (
          <Animated.View
            // Graphite: the page's own ground and a 1 px line in the border colour (the Graphite mock's bar).
            className={graphite ? 'bg-background' : undefined}
            style={[{ position: 'absolute', top: -belowStatusPx - statusPx, left: -sidePx, right: -sidePx, overflow: 'hidden' }, graphite || graffiti ? null : { backgroundColor: ground }, groundStyle]}
          >
            {graffiti ? <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: ground }, fillStyle]} /> : null}
            {/* Graphite: the page's lit ground drawn again from the top of the screen, so the light runs on under the header with no line where it ends (HOUP-763). */}
            {graphite ? (
              <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: windowH }}>
                <KitGround />
              </View>
            ) : null}
            <Animated.View
              pointerEvents="none"
              className={graphite ? 'bg-border' : undefined}
              style={[
                { position: 'absolute', left: 0, right: 0, bottom: 0, height: graphite ? GRAPHITE_HEADER.line.px : POP_HEADER.line.px },
                graphite ? null : { backgroundColor: night ? VAPOR.divider : POP_INK },
                lineStyle,
              ]}
            />
          </Animated.View>
        ) : null}
        {children}
        {on && folded && onBarPress ? (
          <Pressable
            onPress={pressBar}
            accessibilityRole="button"
            accessibilityLabel="Back to the top"
            style={{ position: 'absolute', top: statusBottom, left: -sidePx, right: -sidePx, height: barBottom - statusBottom }}
          />
        ) : null}
      </Animated.View>
      {/* Still at the top of the page's content (absolute: no room in the page's flow, and the header stays its first child). */}
      {on ? <Animated.View ref={anchor} pointerEvents="none" collapsable={false} style={ANCHOR} /> : null}
    </ShrinkContext.Provider>
  );
}

/** Past this much of the fold, a press on the bar takes the page back to its top. */
const POP_HEADER_BAR_PRESS_AT = 0.5;

/** How far the header around this part is folded (0 to 1), or null outside a folding header. */
/** The folded bar's weather chart width for this header (the mock's 180 pt, less on a narrow screen). */
export function usePopSkyChartWidth(): number {
  return React.useContext(ShrinkContext)?.skyChartWidth ?? POP_SKY_CHART.width;
}

/** The folded chart's look for this header's theme (Pop's outside one). */
export function usePopSkyChartLook(): PopSkyChartLook {
  return React.useContext(ShrinkContext)?.skyLook ?? POP_SKY_CHART;
}

/** True inside a Graphite header that folds: its sky part does not shrink. */
export function usePopShrinkGraphite(): boolean {
  const shrink = React.useContext(ShrinkContext);
  return !!shrink?.on && shrink.graphite;
}

export function usePopShrinkProgress(): SharedValue<number> | null {
  const shrink = React.useContext(ShrinkContext);
  return shrink?.on ? shrink.progress : null;
}

const ANCHOR = { position: 'absolute', top: 0, left: 0, width: 1, height: 1, opacity: 0 } as const;

export interface PopShrinkPartProps extends ViewProps {
  /** Which of the mock's parts this is: its path as the header folds. */
  part: PopHeaderPart;
  /** Graphite: the font size the count or label is drawn at, so it ends at the mock's size. */
  fontPx?: number;
}

/** One part of a PopShrinkHeader, moved along the mock's path as the header folds. Outside one, or with it off, it holds still. */
/** How small a faded part is made so it takes no touches (a tiny box at its top left corner, already clear). */
const POP_HEADER_GONE_SCALE = 0.001;

export function PopShrinkPart({ part, fontPx, children, onLayout, style, ...props }: PopShrinkPartProps) {
  const shrink = React.useContext(ShrinkContext);
  const ref = React.useRef<View>(null);
  const fixX = useSharedValue(0);
  const fixY = useSharedValue(0);
  const place = useSharedValue({ x: 0, y: 0, width: 0, height: 0 });
  // A part that fades out stops taking touches once it is gone, so the page under the bar can be tapped.
  // It is shrunk to nothing on the UI thread: no React render mid-scroll (one re-render per fade left
  // some parts drawn with stale values after a fast fling on the phone). Not moved off the screen:
  // a part 10000 px away left whole regions of the page undrawn on the phone.
  const fades = part === 'fade' || part === 'chips' || part === 'bandText';
  const measure = React.useCallback(() => {
    const host = shrink?.host.current;
    const me = ref.current;
    if (!shrink?.on || !host || !me) return;
    // measureLayout reads the layout, not the transforms, so it is the part's place at rest.
    me.measureLayout(host, (x, y, width, height) => {
      place.value = { x, y, width, height };
      if (!shrink.graphite) {
        const fix = popHeaderCorrection(part, { x, y, width, height }, shrink.statusBottom, shrink.hostW.value);
        fixX.value = fix.x;
        fixY.value = fix.y;
        if (part === 'bandSky') shrink.bandSky.value = { x, y, width, height, fixX: fix.x, fixY: fix.y };
      }
      if (part === 'num') {
        shrink.numWidth.value = width;
        shrink.numX.value = x;
        shrink.numY.value = y;
        shrink.numH.value = height;
        shrink.noteNumWidth(Math.round(width));
        if (fontPx) {
          shrink.numPx.value = fontPx;
          shrink.noteNumPx(fontPx);
        }
      }
      if (part === 'label' && fontPx) shrink.labelPx.value = fontPx;
      if (part === 'label') shrink.noteLabelWidth(Math.round(width));
    });
  }, [shrink, part, fontPx, fixX, fixY, place]);

  React.useEffect(() => {
    measure();
  }, [measure, shrink?.layoutTick, shrink?.on]);
  // A label that leaves (the count turned off) must not keep narrowing the folded chart (HOUP-883).
  const noteLabelWidth = shrink?.noteLabelWidth;
  React.useEffect(() => {
    if (part !== 'label' || !noteLabelWidth) return;
    return () => noteLabelWidth(0);
  }, [part, noteLabelWidth]);
  // The band's weather can leave (Weather tile off): its old place must not keep steering the band's box and tips.
  const bandSkyShared = shrink?.bandSky;
  React.useEffect(() => {
    if (part !== 'bandSky' || !bandSkyShared) return;
    return () => {
      bandSkyShared.value = { x: 0, y: 0, width: 0, height: 0, fixX: 0, fixY: 0 };
    };
  }, [part, bandSkyShared]);

  const progress = shrink?.on ? shrink.progress : undefined;
  const numWidth = shrink?.numWidth;
  const graphite = !!shrink?.graphite;
  // Only shared values go into the worklet (a whole context object with refs and functions must not be captured).
  const statusBottom = shrink?.statusBottom ?? 0;
  const hostW = shrink?.hostW;
  const numX = shrink?.numX;
  const numY = shrink?.numY;
  const numH = shrink?.numH;
  const numPx = shrink?.numPx;
  const labelPx = shrink?.labelPx;
  const band = !!shrink?.band;
  const bandSky = shrink?.bandSky;
  const move = useAnimatedStyle(() => {
    if (!progress) return { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] };
    const p = progress.value;
    if (graphite && hostW && numX && numY && numH && numPx && labelPx && numWidth) {
      const m = graphiteHeaderMove(part, p, place.value, {
        statusBottom,
        hostWidth: hostW.value,
        num: { x: numX.value, y: numY.value, width: numWidth.value, height: numH.value },
        numPx: numPx.value,
        labelPx: labelPx.value,
      });
      const gone = fades && p >= GRAPHITE_HEADER.fade.to;
      return {
        opacity: m.opacity,
        transform: [{ translateX: m.x }, { translateY: m.y }, { scale: gone ? POP_HEADER_GONE_SCALE : m.scale }, { scaleY: m.scaleY ?? 1 }],
      };
    }
    const restPx = numPx ? numPx.value : 0;
    const widen = part === 'label' && numWidth ? popHeaderLabelWiden(numWidth.value, restPx) : 0;
    // A label beside the count at rest (HOUP-824) ends where one under it would.
    const beside = part === 'label' && numX ? popHeaderLabelBeside(numX.value, place.value.x) : 0;
    const fix = { x: fixX.value + widen + beside, y: fixY.value };
    const m = band
      ? popHeaderBandMove(part, p, fix, restPx, bandSky ? { x: bandSky.value.fixX, y: bandSky.value.fixY } : undefined)
      : popHeaderMove(part, p, fix, restPx);
    const gone = fades && p >= (part === 'bandText' ? POP_HEADER_BAND.textOut.to : POP_HEADER.fade.to);
    return { opacity: m.opacity, transform: [{ translateX: m.x }, { translateY: m.y }, { scale: gone ? POP_HEADER_GONE_SCALE : m.scale }] };
  });

  return (
    <Animated.View
      ref={ref}
      onLayout={(e) => {
        measure();
        onLayout?.(e);
      }}
      // The mock scales every part from its top left corner.
      {...props}
      style={[style, { transformOrigin: 'left top' }, move]}
    >
      {children}
    </Animated.View>
  );
}

/**
 * The sky band's own box (Guy's pick B, fold F1, HOUP-842): drawn behind the band's contents, it fills the band
 * at rest and, as the header folds, closes to a pill around the weather at the bar's right end and fades (core
 * popBandChrome). Its box is animated, not scaled, so the ink outline keeps its width. Outside a folding header
 * it just fills the band.
 */
export function PopShrinkBandChrome({ style, children, ...props }: ViewProps) {
  const shrink = React.useContext(ShrinkContext);
  const ref = React.useRef<View>(null);
  const rest = useSharedValue({ x: 0, y: 0, width: 0, height: 0 });
  const measureMe = React.useCallback(() => {
    const host = shrink?.host.current;
    const me = ref.current;
    if (!shrink?.on || !host || !me) return;
    me.measureLayout(host, (x, y, width, height) => {
      rest.value = { x, y, width, height };
    });
  }, [shrink, rest]);
  React.useEffect(() => {
    measureMe();
  }, [measureMe, shrink?.layoutTick, shrink?.on]);
  const progress = shrink?.on && !shrink.graphite ? shrink.progress : undefined;
  const bandSky = shrink?.bandSky;
  const box = useAnimatedStyle(() => {
    // No weather in the band (tips alone): it holds still and fades with the date around it.
    if (!progress || !bandSky || rest.value.width === 0 || bandSky.value.width === 0) return { left: 0, top: 0, width: '100%', height: '100%', opacity: 1 };
    const sky = bandSky.value;
    const r = popBandChrome(progress.value, rest.value, sky, { x: sky.fixX, y: sky.fixY });
    return { left: r.x - rest.value.x, top: r.y - rest.value.y, width: r.width, height: r.height, opacity: r.opacity };
  });
  // Faded out, the band's button leaves the screen reader too (the bar's own "back to the top" takes its place).
  // One render when it crosses, not per frame.
  const [gone, setGone] = React.useState(false);
  useAnimatedReaction(
    () => {
      if (!progress || !bandSky || rest.value.width === 0 || bandSky.value.width === 0) return false;
      const sky = bandSky.value;
      return popBandChrome(progress.value, rest.value, sky, { x: sky.fixX, y: sky.fixY }).opacity <= 0;
    },
    (now, before) => {
      if (now !== before) runOnJS(setGone)(now);
    },
  );
  return (
    <View ref={ref} pointerEvents="box-none" style={BAND_FILL} onLayout={measureMe} collapsable={false}>
      <Animated.View
        {...props}
        pointerEvents={gone ? 'none' : 'box-none'}
        importantForAccessibility={gone ? 'no-hide-descendants' : 'auto'}
        accessibilityElementsHidden={gone}
        style={[{ position: 'absolute' }, style, box]}
      >
        {children}
      </Animated.View>
    </View>
  );
}

const BAND_FILL = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;
