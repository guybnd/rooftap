// The numbers and words of Home's hourly forecast (the day ribbon) and the weather band above it.
// Each app draws them with its own parts: apps/web app/home/sky.tsx, apps/mobile features/home/sky.tsx.

import { smoothPath } from '../geometry';
import { conditionForWeatherCode, type RibbonHour, type WeatherData } from '../weather-tips';

/** The line chart: its height, the band the temperature keeps to, and how high certain rain reaches (rain fills up from the floor). */
export const RIBBON_CHART = { height: 44, tempTop: 6, tempBottom: 20, rainMax: 38 } as const;

/** Pop's sticker row: its height and one sticker's. */
export const RIBBON_STICKERS = { rowHeight: 92, height: 34 } as const;

function tempRange(hours: readonly RibbonHour[]): { lo: number; hi: number } {
  const temps = hours.map((h) => h.tempC).filter((t): t is number => t !== null);
  return { lo: Math.min(...temps), hi: Math.max(...temps) };
}

/** The chart's paths, with every hour a column `col` wide: rain as an area from the floor, the temperature as a line over it. */
export function ribbonChart(hours: readonly RibbonHour[], col: number) {
  const { height, tempTop, tempBottom, rainMax } = RIBBON_CHART;
  const width = hours.length * col;
  const xs = hours.map((_, i) => (i + 0.5) * col);
  const { lo, hi } = tempRange(hours);
  const tempY = (t: number) => (hi === lo ? (tempTop + tempBottom) / 2 : tempBottom - ((t - lo) / (hi - lo)) * (tempBottom - tempTop));
  const temps = hours.flatMap((h, i): [number, number][] => (h.tempC === null ? [] : [[xs[i], tempY(h.tempC)]]));
  const rain = hours.map((h, i): [number, number] => [xs[i], height - (h.precipitationProbability / 100) * rainMax]);
  // The area runs edge to edge: it starts and ends at the first and last hour's level.
  const rainLine = rain.length > 0 ? smoothPath([[0, rain[0][1]], ...rain, [width, rain[rain.length - 1][1]]]) : '';
  return {
    width,
    xs,
    /** Null with fewer than two known temperatures: there is no line to draw. */
    tempLine: temps.length > 1 ? smoothPath(temps) : null,
    rainLine,
    rainArea: rainLine ? `${rainLine} L${width},${height} L0,${height} Z` : '',
    anyRain: hours.some((h) => h.precipitationProbability > 0),
  };
}

/** Pop's stickers: six hours, one every second hour from now, each set higher or lower by its temperature. */
export function ribbonStickers(hours: readonly RibbonHour[]) {
  const { rowHeight, height } = RIBBON_STICKERS;
  const shown = hours.filter((_, i) => i % 2 === 0).slice(0, 6);
  const { lo, hi } = tempRange(shown);
  const room = rowHeight - height;
  const top = (t: number | null) => (t === null || hi === lo ? room / 2 : (1 - (t - lo) / (hi - lo)) * (room - 4) + 2);
  const stickers = shown.map((hour) => ({
    hour,
    top: top(hour.tempC),
    temp: hour.tempC === null ? '–' : `${hour.tempC}°`,
  }));
  return {
    stickers,
    /** The hour of the picked sticker. None when a new forecast has fewer. */
    pickedHour: (picked: number | null) => (picked === null ? null : (stickers[picked]?.hour ?? null)),
    /** The dotted line through the stickers' middles, with every sticker a column `col` wide. Null with fewer than two. */
    line: (col: number) => (stickers.length > 1 ? stickers.map((s, i) => `${i ? 'L' : 'M'}${(i + 0.5) * col},${s.top + height / 2}`).join(' ') : null),
  };
}

/** The hour under a finger or pointer `x` across a ribbon `width` wide. */
export function ribbonHourAt(x: number, width: number, count: number): number {
  return Math.max(0, Math.min(count - 1, Math.floor((x / width) * count)));
}

/** One hour as a screen reader says it: "7 PM, 21 degrees, 40% chance of rain, Rain". */
export function ribbonHourSentence(h: RibbonHour): string {
  const parts = [h.fullLabel];
  if (h.tempC !== null) parts.push(`${h.tempC} degrees`);
  parts.push(`${h.precipitationProbability}% chance of rain`);
  if (h.weatherCode !== null) parts.push(conditionForWeatherCode(h.weatherCode).label);
  return parts.join(', ');
}

/** The weather now as a screen reader says it: "21 degrees, Rain. Rain from 3 PM". */
export function skySentence(weather: Pick<WeatherData, 'tempC' | 'weatherCode'>, headline?: string): string {
  return `${Math.round(weather.tempC)} degrees, ${conditionForWeatherCode(weather.weatherCode).label}. ${headline ?? ''}`;
}

/** Pop's weather band in words: the weather when it shows, then the tips beside it. */
export function skyBandSentence(weather: Pick<WeatherData, 'tempC' | 'weatherCode'> | undefined, headline: string | undefined, tips: readonly { tag: string }[]): string {
  return [weather ? skySentence(weather, headline) : '', tips.map((t) => t.tag).join(', ')].filter(Boolean).join('. ');
}
