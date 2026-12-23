// HOUP-1191: the numbers and words of Home's hourly forecast, once for the phone and the web.
import { describe, expect, it } from 'vitest';
import type { RibbonHour } from '../weather-tips';
import { RIBBON_CHART, ribbonChart, ribbonHourAt, ribbonHourSentence, ribbonStickers, skyBandSentence, skySentence } from './sky-ribbon';

const hour = (i: number, over: Partial<RibbonHour> = {}): RibbonHour => ({
  key: `h${i}`, label: `${i}p`, isNow: i === 0, tempC: 10 + i, showTemp: true, precipitationProbability: 0,
  rainLikely: false, hasItem: false, isSunset: false, fullLabel: `${i} PM`, dayStart: null, weatherCode: 61, ...over,
});
const hours = (n: number) => Array.from({ length: n }, (_, i) => hour(i));

describe('ribbonChart', () => {
  it('puts each hour in the middle of its column, the coldest at the foot of the temperature band', () => {
    const chart = ribbonChart(hours(3), 40);
    expect(chart).toMatchObject({ width: 120, xs: [20, 60, 100], anyRain: false });
    expect(chart.tempLine).toMatch(/^M20,20/);
    expect(chart.tempLine).toMatch(/100,6$/);
  });

  it('fills rain from the floor, edge to edge', () => {
    const chart = ribbonChart([hour(0, { precipitationProbability: 100 }), hour(1)], 40);
    expect(chart.anyRain).toBe(true);
    expect(chart.rainLine).toMatch(new RegExp(`^M0,${RIBBON_CHART.height - RIBBON_CHART.rainMax}`));
    expect(chart.rainArea).toMatch(/ L80,44 L0,44 Z$/);
  });

  it('draws no line with one known temperature, and nothing with no hours', () => {
    expect(ribbonChart([hour(0), hour(1, { tempC: null })], 40).tempLine).toBeNull();
    expect(ribbonChart([], 40)).toMatchObject({ width: 0, tempLine: null, rainLine: '', rainArea: '', anyRain: false });
  });
});

describe('ribbonStickers', () => {
  it('takes every second hour, six at most, the warmest highest', () => {
    const { stickers, line } = ribbonStickers(hours(16));
    expect(stickers.map((s) => s.hour.key)).toEqual(['h0', 'h2', 'h4', 'h6', 'h8', 'h10']);
    expect([stickers[0].top, stickers[5].top]).toEqual([56, 2]);
    expect(line(100)).toMatch(/^M50,73 L150,/);
  });

  it('keeps an unknown or an even temperature in the middle, and needs two for a line', () => {
    const { stickers, line } = ribbonStickers([hour(0, { tempC: null })]);
    expect(stickers[0]).toMatchObject({ top: 29, temp: '–' });
    expect(line(100)).toBeNull();
  });
});

it('finds the hour under a finger, and stays on the ribbon', () => {
  expect([-5, 0, 119, 120, 500].map((x) => ribbonHourAt(x, 240, 12))).toEqual([0, 0, 5, 6, 11]);
});

it('says an hour, the weather and the band in words', () => {
  expect(ribbonHourSentence(hour(1, { precipitationProbability: 40 }))).toBe('1 PM, 11 degrees, 40% chance of rain, Rain');
  expect(ribbonHourSentence(hour(1, { tempC: null, weatherCode: null }))).toBe('1 PM, 0% chance of rain');
  const weather = { tempC: 20.6, weatherCode: 61 };
  expect(skySentence(weather, 'Rain at 3p')).toBe('21 degrees, Rain. Rain at 3p');
  expect(skyBandSentence(weather, 'Rain at 3p', [{ tag: 'Umbrella' }, { tag: 'UV high' }])).toBe('21 degrees, Rain. Rain at 3p. Umbrella, UV high');
  expect(skyBandSentence(undefined, undefined, [{ tag: 'UV high' }])).toBe('UV high');
});
