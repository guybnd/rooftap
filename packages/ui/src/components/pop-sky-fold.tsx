// Pop, folded Home header (HOUP-750, Guy picked chart A, Dec 8): the weather
// sticker fades into its bare icon and temperature, flush right, and a plain
// chart of the next hours grows out to its left. The sky part around it is
// scaled down as the header folds (core POP_HEADER.sky.scale), so the bare
// row and the chart are drawn that much larger here: on the bar they come out
// at the pick page's sizes (core POP_SKY_CHART).
import * as React from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import type { LucideIcon } from 'lucide-react-native';
import { POP_HEADER, popBandSkySwap, popSkyBare, popSkyGrow, popSkyStickerOut, type PopSkyChartHours } from '@homeup/core';
import { usePopShrinkGraphite, usePopShrinkProgress, usePopSkyChartLook, usePopSkyChartWidth } from './pop-shrink-header';
import { PopSkyChart } from './pop-sky-chart';
import { Text } from './text';

/** Pop's sky part's scale at the end of the fold: everything here is drawn 1 / that larger. Graphite's does not shrink. */
const POP_UP = 1 / POP_HEADER.sky.scale;
/** The bare row's own width past the chart: wider than the sticker, so a narrow sticker never squeezes the chart (it runs out to the left). */
const ROW_EXTRA = 160;

export interface PopSkyFoldProps {
  /** The weather sticker as it shows on the open header. */
  children: React.ReactNode;
  Icon: LucideIcon;
  tempC: number;
  /** The next hours, for the chart; none leaves the chart out. */
  hours: PopSkyChartHours | undefined;
  ink: string;
  /** The face the sticker's temperature uses (the bare one keeps it). */
  faceStyle: object;
  /** The bare icon's colour when it is not the ink (Graphite's sun hue). */
  iconInk?: string;
  /** The sky part's scale at the end of the fold, when it is not the sticker's (the sky band's weather, HOUP-842). */
  endScale?: number;
}

/** Outside a folding header it is just the sticker. */
export function PopSkyFold({ children, Icon, tempC, hours, ink, faceStyle, iconInk, endScale }: PopSkyFoldProps) {
  const progress = usePopShrinkProgress();
  const chartW = usePopSkyChartWidth();
  const look = usePopSkyChartLook();
  const graphite = usePopShrinkGraphite();
  const UP = graphite ? 1 : endScale ? 1 / endScale : POP_UP;
  const CHART_W = chartW * UP;
  const CHART_H = look.height * UP;
  // Graphite's sky part keeps its size, so once faded out the sticker is made tiny to take no touches (as the header's faded parts).
  // The sky band's weather (endScale set) stays in view the whole fold: its band face hands over to the bare one in
  // place, and only the chart fades in as it grows (HOUP-842, the F1 mock).
  const band = !graphite && !!endScale;
  const stickerStyle = useAnimatedStyle(() => {
    if (band) return { opacity: progress ? 1 - popBandSkySwap(progress.value) : 1 };
    const out = progress ? popSkyStickerOut(progress.value) : 0;
    return { opacity: 1 - out, transform: [{ scale: graphite && out >= 1 ? 0.001 : 1 }] };
  }, [graphite, band]);
  const bareStyle = useAnimatedStyle(() => ({ opacity: band ? 1 : progress ? popSkyBare(progress.value) : 0 }), [band]);
  const bareTempStyle = useAnimatedStyle(() => ({ opacity: band ? (progress ? popBandSkySwap(progress.value) : 0) : 1 }), [band]);
  const chartFadeStyle = useAnimatedStyle(() => ({ opacity: band ? (progress ? popSkyGrow(progress.value) : 0) : 1 }), [band]);
  const growStyle = useAnimatedStyle(() => ({ width: progress ? CHART_W * popSkyGrow(progress.value) : 0 }), [CHART_W]);
  // The same views with or without a folding header, so the sticker never remounts when the header turns on or off.
  return (
    <View style={FOLD_ROOT}>
      <Animated.View style={[{ transformOrigin: 'left top' }, stickerStyle]}>{children}</Animated.View>
      {progress ? (
      <Animated.View
        pointerEvents="none"
        style={[{ position: 'absolute', top: 0, bottom: 0, right: 0, width: CHART_W + ROW_EXTRA * UP, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: look.gap * UP }, bareStyle]}
      >
        {hours ? (
          <Animated.View style={[{ height: CHART_H, overflow: 'hidden', flexShrink: 0 }, growStyle, chartFadeStyle]}>
            <View style={{ position: 'absolute', right: 0, top: 0, width: CHART_W, height: CHART_H }}>
              <PopSkyChart hours={hours} ink={ink} look={look} width={chartW} drawWidth={CHART_W} drawHeight={CHART_H} />
            </View>
          </Animated.View>
        ) : null}
        <Animated.View style={[{ flexDirection: 'row', alignItems: 'center', flexShrink: 0, gap: look.tempGap * UP }, bareTempStyle]}>
          <Icon size={look.iconPx * UP} color={iconInk ?? ink} />
          <Text style={[faceStyle, { fontSize: look.tempPx * UP, lineHeight: look.tempPx * UP * 1.15, color: ink, fontVariant: ['tabular-nums'] }]}>
            {`${Math.round(tempC)}°`}
          </Text>
        </Animated.View>
      </Animated.View>
      ) : null}
    </View>
  );
}

/** It may shrink in a row, as the sticker alone did. */
const FOLD_ROOT = { minWidth: 0, flexShrink: 1 } as const;
