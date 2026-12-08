// Pop, folded Home header (HOUP-750, Guy picked chart A, Dec 8): as the
// header folds, the weather sticker fades out to its bare icon and
// temperature, flush right, and a plain line chart of the next hours grows
// out to its left. The numbers are the pick page's mock (wxpick gen.py,
// `line_chart`): eight hours, the temperature as an ink line with a dot at
// Now, a pale blue band over the rainy hours, and three small labels.

export const POP_SKY_CHART = {
  /** The chart's size on the folded bar (pt). */
  width: 180,
  height: 36,
  /** Hours drawn, from the current one. */
  hours: 8,
  /** The line's first and last points sit this far in from the ends. */
  padX: 4,
  /** The line keeps to the top: 4 pt from the top, 12 pt above the foot (the labels' row). */
  top: 4,
  foot: 12,
  /** The coldest and warmest hours sit this many degrees in from the chart's floor and ceiling. */
  marginC: 1,
  line: 1.6,
  /** The header's width in the mock (412 pt phone less its 20 pt sides), where the chart has its full width. */
  mockHeaderWidth: 372,
  /** The narrowest the chart gets on a small screen before it would be no use. */
  minWidth: 96,
  dot: 2.6,
  /** The "Now" dot as the pick page drew it: lime with an ink ring (measured off its frame at 3x). */
  dotFill: '#c4f030',
  dotRing: 1.4,
  /** An hour is rainy from this chance of rain (%). */
  rainAt: 40,
  /** The rain band reaches this far past its first and last rainy hour, stops 11 pt above the foot, corners 4. */
  bandPad: 8,
  bandFoot: 11,
  bandRadius: 4,
  bandFill: '#bcdcff',
  bandOpacity: 0.8,
  rainInk: '#1f5fae',
  label: 8,
  labelOpacity: 0.7,
  /** The gap between the chart and the temperature (pt). */
  gap: 10,
  /** The bare temperature: icon and figure size on the bar (pt), and the gap between them. */
  iconPx: 15,
  tempPx: 17,
  tempGap: 3,
  /** Room the "rain" label leaves for "Now" on the left and "3p 20°" on the right (pt from each end). */
  rainClear: { start: 22, end: 44 },
  /**
   * Over the fold (header progress 0 to 1): the sticker fades out over `out`, then its bare icon and
   * temperature fade in over `in` and the chart grows out to their left over `grow`. Nearly one after the
   * other: the bare one starts only as the sticker's last few per cent go, so two temperatures never read
   * side by side (the sticker's sits at its left, the bare one flush right).
   * The pick page showed only the folded end; these spans are ours (the design did not cover the way there).
   */
  out: { from: 0.4, to: 0.62 },
  in: { from: 0.58, to: 0.85 },
  grow: { from: 0.6, to: 1 },
} as const;

type Widen<T> = T extends number ? number : T extends string ? string : T extends { from: number; to: number } ? { from: number; to: number } : T extends object ? { [K in keyof T]: Widen<T[K]> } : T;
/** A chart's look: Pop's (POP_SKY_CHART) or another theme's. */
export type PopSkyChartLook = { [K in keyof typeof POP_SKY_CHART]: Widen<(typeof POP_SKY_CHART)[K]> };

/**
 * Graphite's folded chart (HOUP-760): the Graphite frame of the same pick page (chart A), drawn 150 by 40 pt
 * next to a 24 pt temperature with an 18 pt sun, an amber Now dot with no ring and a pale blue rain band.
 * The spans over the fold are Pop's.
 */
export const GRAPHITE_SKY_CHART: PopSkyChartLook = {
  ...POP_SKY_CHART,
  width: 150,
  height: 40,
  foot: 14,
  mockHeaderWidth: 372,
  dotFill: '#f5b83d',
  dotRing: 0,
  bandFoot: 13,
  bandRadius: 5,
  bandFill: '#7cb8ff',
  bandOpacity: 0.18,
  rainInk: '#7cb8ff',
  label: 9,
  labelOpacity: 0.55,
  gap: 12,
  iconPx: 18,
  tempPx: 24,
  tempGap: 5,
};

function span(p: number, r: { from: number; to: number }): number {
  'worklet';
  const t = Math.min(Math.max((p - r.from) / (r.to - r.from), 0), 1);
  return t * t * (3 - 2 * t);
}

/** How far the weather sticker has faded out (0 shown, 1 gone) at header fold `p`. */
export function popSkyStickerOut(p: number): number {
  'worklet';
  return span(p, POP_SKY_CHART.out);
}

/** How far the bare icon and temperature have faded in (0 none, 1 shown) at header fold `p`. */
export function popSkyBare(p: number): number {
  'worklet';
  return span(p, POP_SKY_CHART.in);
}

/**
 * The chart's width for a header `headerWidth` wide whose folded label sits `labelWiden` further right (a two
 * digit count). The mock had one width (412 pt): on a narrower screen or with a wider count the chart gives up
 * that room, so it never runs into "to do today" (the design did not cover other widths).
 */
export function popSkyChartWidth(headerWidth: number, labelWiden: number = 0, c: PopSkyChartLook = POP_SKY_CHART): number {
  if (!(headerWidth > 0)) return c.width;
  return Math.round(Math.min(c.width, Math.max(c.minWidth, c.width + headerWidth - c.mockHeaderWidth - labelWiden)));
}

/** How much of the chart has grown out (0 none, 1 all) at header fold `p`. */
export function popSkyGrow(p: number): number {
  'worklet';
  return span(p, POP_SKY_CHART.grow);
}

export interface PopSkyChartHours {
  /** ISO local-time strings, the first is the current hour. */
  times: string[];
  tempC: number[];
  precipitationProbability: number[];
}

export interface PopSkyChartGeometry {
  points: { x: number; y: number }[];
  /** The band over the rainy hours, or null for a dry day. */
  band: { x: number; width: number; height: number } | null;
  /** Where "rain" is written, under the band's middle. */
  rainX: number | null;
  /** The last hour's label: "3p" and its temperature. */
  end: { x: number; hour: string; tempC: number };
}

/** "3p", "11a", "12p": the hour of an ISO local time, as the mock writes it. */
export function popSkyHour(iso: string): string {
  const h = Number(iso.slice(11, 13));
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}${h >= 12 ? 'p' : 'a'}`;
}

/** The chart for the next hours, or null when fewer than two hours are known. */
export function popSkyChart(ahead: PopSkyChartHours | undefined, width: number = POP_SKY_CHART.width, height: number = POP_SKY_CHART.height, look: PopSkyChartLook = POP_SKY_CHART): PopSkyChartGeometry | null {
  if (!ahead) return null;
  const L = look;
  // The forecast can hold null hours (Open-Meteo): keep only hours with a real temperature.
  const keep: number[] = [];
  for (let i = 0; i < ahead.times.length && keep.length < L.hours; i++) {
    if (Number.isFinite(ahead.tempC[i])) keep.push(i);
  }
  const n = keep.length;
  if (n < 2) return null;
  const temps = keep.map((i) => ahead.tempC[i]);
  const rain = keep.map((i) => ahead.precipitationProbability[i] ?? 0);
  const times = keep.map((i) => ahead.times[i]);
  const lo = Math.min(...temps) - L.marginC;
  const hi = Math.max(...temps) + L.marginC;
  const range = Math.max(hi - lo, 1e-6);
  const x0 = L.padX;
  const x1 = width - L.padX;
  const xs = temps.map((_, i) => x0 + ((x1 - x0) * i) / (n - 1));
  const points = temps.map((t, i) => ({ x: xs[i], y: L.top + ((hi - t) / range) * (height - L.top - L.foot) }));
  const rainy = xs.filter((_, i) => rain[i] >= L.rainAt);
  let band: PopSkyChartGeometry['band'] = null;
  if (rainy.length) {
    const bx0 = Math.max(rainy[0] - L.bandPad, 0);
    const bx1 = Math.min(rainy[rainy.length - 1] + L.bandPad, width);
    band = { x: bx0, width: bx1 - bx0, height: height - L.bandFoot };
  }
  // "rain" sits under the band, unless it would run into "Now" or the last hour's label.
  const mid = rainy.length ? (rainy[0] + rainy[rainy.length - 1]) / 2 : null;
  const rainX = mid !== null && mid >= L.rainClear.start && mid <= width - L.rainClear.end ? mid : null;
  return {
    points,
    band,
    rainX,
    end: { x: xs[n - 1], hour: popSkyHour(times[n - 1]), tempC: Math.round(temps[n - 1]) },
  };
}
