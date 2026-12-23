// What the web and phone screens of Shopper share: labels, options, tones, prop
// types and small helpers. One copy, so a change lands on both
// (apps/web/src/lib/twin-code.test.ts keeps it so).
import { formatDate } from '../../locale';
import { formatMoney } from '../../money-format';
import { DEAL_META, hitTarget, priceChartScale, priceDayLabel, type DailyPrice, type DealRating, type ShopperRowSummary, type ShopperWantStatus } from './shopper';
import { type ScoutWhere, SCOUT_NEED_BY_OPTIONS } from './shopper-scout';

export type PriceRange = '30' | '90' | '365';

export const PRICE_RANGES: { value: PriceRange; label: string }[] = [
  { value: '30', label: '30d' },
  { value: '90', label: '90d' },
  { value: '365', label: '1y' },
];

export const SHOPPER_TABS: { value: ShopperWantStatus; label: string }[] = [
  { value: 'watching', label: 'Watching' },
  { value: 'idea', label: 'Ideas' },
  { value: 'bought', label: 'Bought' },
];

export const SCOUT_WHERE_OPTIONS: ScoutWhere[] = ['nearby', 'online', 'secondhand'];

export type ScoutNeedBy = (typeof SCOUT_NEED_BY_OPTIONS)[number]['value'];

export const WANT_STATUS_LABEL: Record<ShopperWantStatus, string> = {
  watching: 'Watching',
  idea: 'Idea',
  bought: 'Bought',
};

export function wantPriceText(cents: number | null): string {
  return cents == null ? '' : String(cents / 100);
}

export interface ShopperLookupResult {
  offers: number;
  sources: string[];
  failed: string[];
}

export interface ShopperSourceInfo {
  id: string;
  name: string;
  capabilities: string[];
  attribution: string;
  homepage: string;
  /** The household's Settings > Shopper switch (HOUP-437). */
  enabled: boolean;
}

/** A deal rating's colour, as a class, for the price line and its words. */
export function dealToneClass(rating: DealRating | null): string {
  if (rating === 'great' || rating === 'good') return 'text-success';
  if (rating === 'wait') return 'text-warning';
  return 'text-muted-foreground';
}

/** The word a watched item's row leads with: where it stands, or how good the price is. */
export function wantStatusWord(row: ShopperRowSummary): { text: string; className: string } | null {
  const { want, verdict } = row;
  if (want.status === 'bought') return null;
  if (want.status === 'idea') return { text: 'Idea', className: 'text-muted-foreground' };
  if (want.best_cents == null) return { text: want.last_checked_at ? 'No prices found' : 'Checking', className: 'text-muted-foreground' };
  if (hitTarget(want)) return { text: 'Hit target', className: 'text-success' };
  if (!verdict.rating) return null;
  return { text: DEAL_META[verdict.rating].label, className: dealToneClass(verdict.rating) };
}

/** The plain words after a row's deal word: when it was bought, the target, the usual price, or the shop. */
export function wantFragment({ want, verdict }: ShopperRowSummary, currency: string): string | null {
  if (want.status === 'bought') {
    return want.bought_at ? `bought ${formatDate(new Date(want.bought_at), { day: 'numeric', month: 'short' })}` : 'bought';
  }
  if (want.target_cents != null && !hitTarget(want)) return `target ${formatMoney(want.target_cents, { currency })}`;
  if (verdict.stats && verdict.rating) return `usual ${formatMoney(verdict.stats.median, { currency })}`;
  return want.best_store ?? null;
}

/** A polyline's points, and the point for today, which the drawing marks with a dot. */
function priceLine(series: readonly DailyPrice[], x: (i: number) => number, y: (cents: number) => number) {
  return {
    points: series.map((p, i) => `${x(i).toFixed(1)},${y(p.cents).toFixed(1)}`).join(' '),
    today: { cx: x(series.length - 1), cy: y(series[series.length - 1].cents) },
  };
}

/** A row's 52 x 18 trend, or null for fewer than two days. */
export function sparklineDrawing(series: readonly DailyPrice[]) {
  if (series.length < 2) return null;
  const { x, y } = priceChartScale(series, 52, 18, 2);
  return priceLine(series, x, y);
}

/** The history card's chart at `width` x `height`: the usual band, the line, today's point and its spoken label. Null for fewer than two days. */
export function priceChartDrawing(
  series: readonly DailyPrice[],
  usual: { from: number; to: number } | null,
  currency: string,
  { width, height, pad }: { width: number; height: number; pad: number },
) {
  if (series.length < 2) return null;
  // Keep the usual band inside the scale so it is always drawn to the same axis.
  const withBand = usual ? [...series, { day: '', cents: usual.from }, { day: '', cents: usual.to }] : series;
  const { y, min, max } = priceChartScale(withBand, width, height, pad);
  const x = (i: number) => pad + (i / (series.length - 1)) * (width - pad * 2);
  const money = (cents: number) => formatMoney(cents, { currency });
  return {
    ...priceLine(series, x, y),
    band: usual && { x: 0, y: y(usual.to), width, height: Math.max(2, y(usual.from) - y(usual.to)) },
    label: `Price over ${series.length} days, from ${money(min)} to ${money(max)}, now ${money(series[series.length - 1].cents)}`,
    firstDay: priceDayLabel(series[0].day),
    usualText: usual && `usual ${money(usual.from)} to ${money(usual.to)}`,
  };
}
