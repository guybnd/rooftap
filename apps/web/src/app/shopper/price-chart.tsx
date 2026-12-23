'use client';

// HOUP-434: Shopper's two price drawings. The sparkline is a row's 52px trend
// (H3: a meter-sized readout scoped to its row); the chart is the detail
// screen's history card. Both draw the daily lows from core dailyLows(), in
// the foreground ink with today's point in the deal's status hue.
// Native twin: apps/mobile/src/features/shopper/price-chart.tsx.
import { dealToneClass, priceChartDrawing, sparklineDrawing, type DailyPrice, type DealRating } from '@homeup/core';

/** 52 x 18 trend for a row; nothing for fewer than two days. */
export function Sparkline({ series, rating }: { series: readonly DailyPrice[]; rating: DealRating | null }) {
  const line = sparklineDrawing(series);
  if (!line) return null;
  return (
    <svg viewBox="0 0 52 18" width={52} height={18} aria-hidden className={dealToneClass(rating)}>
      <polyline points={line.points} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" />
      <circle {...line.today} r={2} fill="currentColor" />
    </svg>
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
  const chart = priceChartDrawing(series, usual, currency, { width: 320, height: 120, pad: 8 });
  if (!chart) {
    return <p className="py-6 text-center text-sm text-muted-foreground">The chart fills in as prices are checked each day.</p>;
  }
  return (
    <figure className="m-0 space-y-1.5">
      <svg viewBox="0 0 320 120" className="block h-auto w-full" role="img" aria-label={chart.label}>
        {chart.band && <rect {...chart.band} className="fill-foreground/[0.07]" />}
        <polyline
          points={chart.points}
          fill="none"
          className="stroke-foreground/75"
          strokeWidth={2}
          strokeLinejoin="round"
        />
        <circle {...chart.today} r={4.5} className={dealToneClass(rating)} fill="currentColor" />
      </svg>
      <figcaption className="flex justify-between font-mono text-[11.5px] text-muted-foreground tabular-nums">
        <span>{chart.firstDay}</span>
        {chart.usualText && <span>{chart.usualText}</span>}
        <span>today</span>
      </figcaption>
    </figure>
  );
}
