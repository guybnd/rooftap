// The loading shape (HOUP-719, Guy's picks "skel" A and "swap" A, Dec 8 2026).
// A page with nothing saved on this device yet draws its real blocks in
// outline (a Hero card, a list card of rows), with soft ink bars where the
// words go, and the bars breathe. Nothing shows for the first
// SKELETON.showAfterMs, so a quick load never flashes it. When the content
// replaces it, the content's blocks land the way a page arrives
// (useArriveOnContent). Every tab screen's loading state is this one part.
// Values: core skeleton.ts, from the pick page's mock.
import * as React from 'react';
import { View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming, type SharedValue } from 'react-native-reanimated';
import { POP_INK, SKELETON, VAPOR, skeletonInk, skeletonRowWidths } from '@homeup/core';
import { cn } from '../lib/cn';
import { useStillMotion, useThemeMaterial } from '../theme/theme-provider';
import { CardBox } from './card';
import { useArriveOnContent } from './arrive';
import { ScreenBackground } from './screen-background';

/** The theme's ink: Pop's by day or at night, else near-black or white by scheme. */
function useSkeletonInk(): string {
  const material = useThemeMaterial();
  if (material.pop) return material.scheme === 'dark' ? VAPOR.ink : POP_INK;
  return material.scheme === 'dark' ? '#FFFFFF' : POP_INK;
}

/** The breath every bar, tile and box of the shape shares: opacity 1 to SKELETON.breathTo and back. */
function useBreathValue(run: boolean): SharedValue<number> {
  const still = useStillMotion();
  const breath = useSharedValue(1);
  React.useEffect(() => {
    if (!run) return;
    if (still) {
      cancelAnimation(breath);
      breath.value = 1;
      return;
    }
    breath.value = withRepeat(withTiming(SKELETON.breathTo, { duration: SKELETON.breathMs, easing: Easing.inOut(Easing.ease) }), -1, true);
    return () => cancelAnimation(breath);
  }, [breath, still, run]);
  return breath;
}

/** One breath for a whole shape (a page, a list card): its rows follow it rather than each running a loop of its own. */
const BreathContext = React.createContext<SharedValue<number> | null>(null);

function BreathScope({ children }: { children: React.ReactNode }) {
  const outer = React.useContext(BreathContext);
  const own = useBreathValue(!outer);
  return <BreathContext.Provider value={outer ?? own}>{children}</BreathContext.Provider>;
}

/** The breath's style: the shape's shared breath, or one of its own for a part drawn alone. */
function useBreath() {
  const shared = React.useContext(BreathContext);
  const own = useBreathValue(!shared);
  const breath = shared ?? own;
  return useAnimatedStyle(() => ({ opacity: breath.value }), [breath]);
}

function Bar({ width, height, radius = 999, color }: { width: number | `${number}%`; height: number; radius?: number; color: string }) {
  return <View style={{ width, height, borderRadius: radius, backgroundColor: color }} />;
}

/** One ghost row: the three-slot line item (tile, title and line, check box) in outline. */
export function SkeletonRow({ index = 0 }: { index?: number }) {
  const ink = useSkeletonInk();
  const breath = useBreath();
  const w = skeletonRowWidths(index);
  const bar = skeletonInk(ink, SKELETON.barAlpha);
  const outline = skeletonInk(ink, SKELETON.outlineAlpha);
  return (
    <Animated.View className="min-h-[55px] flex-row items-center gap-3 p-3" style={breath}>
      <View style={{ width: 36, height: 36, borderRadius: 18, borderWidth: 2.5, borderColor: outline, backgroundColor: skeletonInk(ink, SKELETON.tileAlpha) }} />
      <View className="min-w-0 flex-1" style={{ gap: SKELETON.barGapPx }}>
        <Bar width={`${w.title}%`} height={SKELETON.titleBarPx} color={bar} />
        <Bar width={`${w.sub}%`} height={SKELETON.subBarPx} color={bar} />
      </View>
      <View style={{ width: 24, height: 24, borderRadius: 7, borderWidth: 2.5, borderColor: outline }} />
    </Animated.View>
  );
}

const POP_RULE: ViewStyle = { height: 2 };

/** A ghost list card: `rows` ghost rows in the theme's list card, with its dividers. */
export function SkeletonList({ rows = SKELETON.rows, className }: { rows?: number; className?: string }) {
  const material = useThemeMaterial();
  const ink = useSkeletonInk();
  return (
    <CardBox className={cn('overflow-hidden rounded-3xl border border-border/60 bg-card', className)}>
      <BreathScope>
        {Array.from({ length: rows }, (_, i) => (
          <React.Fragment key={i}>
            {i > 0 && <View className="h-px bg-border" style={material.pop ? [POP_RULE, { backgroundColor: material.scheme === 'dark' ? '#43236B' : ink }] : undefined} />}
            <SkeletonRow index={i} />
          </React.Fragment>
        ))}
      </BreathScope>
    </CardBox>
  );
}

/** A ghost Hero lede card: the number and its label. */
export function SkeletonHero({ className }: { className?: string }) {
  const ink = useSkeletonInk();
  const breath = useBreath();
  const bar = skeletonInk(ink, SKELETON.barAlpha);
  return (
    <CardBox className={cn('overflow-hidden rounded-3xl border border-border/60 bg-card px-4 py-3.5', className)}>
      <Animated.View style={[{ gap: SKELETON.heroLabel.gapPx }, breath]}>
        <Bar width={SKELETON.heroNumber.width} height={SKELETON.heroNumber.height} radius={SKELETON.heroNumber.radius} color={bar} />
        <Bar width={SKELETON.heroLabel.width} height={SKELETON.heroLabel.height} color={bar} />
      </Animated.View>
    </CardBox>
  );
}

/** True once SKELETON.showAfterMs has passed since the first draw. */
function useShowAfter(): boolean {
  const [show, setShow] = React.useState(false);
  React.useEffect(() => {
    const timer = setTimeout(() => setShow(true), SKELETON.showAfterMs);
    return () => clearTimeout(timer);
  }, []);
  return show;
}

export interface SkeletonPageProps {
  /** Draw a Hero lede card above the list. Default true. */
  hero?: boolean;
  /** Rows in the list card. */
  rows?: number;
  className?: string;
}

/**
 * A whole page that is still loading with nothing saved: a ghost Hero card
 * and a ghost list card on the page's ground. Return it where a screen
 * showed a spinner. Its blocks are not stickers that arrive; the content
 * that replaces it is.
 */
export function SkeletonPage({ hero = true, rows, className }: SkeletonPageProps) {
  const show = useShowAfter();
  useArriveOnContent(show);
  // Where the page's own content starts: below the status bar, as the tab screens pad their lists.
  const insets = useSafeAreaInsets();
  return (
    <ScreenBackground className={className}>
      {show ? (
        <View className="gap-4 px-4" style={{ paddingTop: insets.top + 16 }} accessible accessibilityLabel="Loading" accessibilityRole="progressbar">
          <BreathScope>
            {hero ? <SkeletonHero /> : null}
            <SkeletonList rows={rows} />
          </BreathScope>
        </View>
      ) : null}
    </ScreenBackground>
  );
}
