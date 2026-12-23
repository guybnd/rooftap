// HOUP-434: Shopper's two price drawings. The sparkline is a row's 52px trend
// (H3: a meter-sized readout scoped to its row); the chart is the detail
// screen's history card. Both draw the daily lows from core dailyLows(), in
// the foreground ink with today's point in the deal's status hue. The Svg is
// wired into NativeWind so a `text-*` class sets its `color`, which the
// marks read as currentColor (the same tone classes web uses).
// Web twin: apps/web/src/app/shopper/price-chart.tsx.
import * as React from 'react';
import { View } from 'react-native';
import Svg, { Circle, G, Polyline, Rect } from 'react-native-svg';
import { cssInterop } from 'nativewind';
import { Text } from '@homeup/ui';
import { dealToneClass, priceChartDrawing, sparklineDrawing, type DailyPrice, type DealRating } from '@homeup/core';

cssInterop(Svg, { className: { target: 'style', nativeStyleToProp: { color: true } } });
cssInterop(G, { className: { target: false, nativeStyleToProp: { color: true } } });

/** 52 x 18 trend for a row; nothing for fewer than two days. */
export function Sparkline({ series, rating }: { series: readonly DailyPrice[]; rating: DealRating | null }) {
  const line = sparklineDrawing(series);
  if (!line) return null;
  return (
    <Svg width={52} height={18} viewBox="0 0 52 18" className={dealToneClass(rating)} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Polyline points={line.points} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" />
      <Circle {...line.today} r={2} fill="currentColor" />
    </Svg>
  );
}

/** The history card's chart: the usual band, the daily lows, today's point. */
export function PriceChart({
  series,
  usual,
  rating,
  currency,
}: {
  series: readonly DailyPrice[];
  usual: { from: number; to: number } | null;
  rating: DealRating | null;
  currency: string;
}) {
  const [width, setWidth] = React.useState(0);
  const chart = priceChartDrawing(series, usual, currency, { width: width || 320, height: 120, pad: 8 });
  if (!chart) {
    return <Text className="py-6 text-center text-sm text-muted-foreground">The chart fills in as prices are checked each day.</Text>;
  }
  return (
    <View className="gap-1.5">
      <View
        onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}
        accessible
        accessibilityRole="image"
        accessibilityLabel={chart.label}
        style={{ height: 120 }}
      >
        {width > 0 && (
          <Svg width={width} height={120} className="text-foreground">
            {chart.band && <Rect {...chart.band} fill="currentColor" fillOpacity={0.07} />}
            <Polyline points={chart.points} fill="none" stroke="currentColor" strokeOpacity={0.75} strokeWidth={2} strokeLinejoin="round" />
            <G className={dealToneClass(rating)}>
              <Circle {...chart.today} r={4.5} fill="currentColor" />
            </G>
          </Svg>
        )}
      </View>
      <View className="flex-row justify-between">
        <Text className="font-mono text-[11.5px] text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
          {chart.firstDay}
        </Text>
        {chart.usualText && (
          <Text className="font-mono text-[11.5px] text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
            {chart.usualText}
          </Text>
        )}
        <Text className="font-mono text-[11.5px] text-muted-foreground">today</Text>
      </View>
    </View>
  );
}
