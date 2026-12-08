import { describe, expect, it } from 'vitest';
import { popSkyChart, popSkyChartWidth, popSkyHour } from './pop-sky-chart';

// The pick page's own data (wxpick gen.py): eight hours from 8 AM.
const times = Array.from({ length: 8 }, (_, i) => `2026-12-09T${String(8 + i).padStart(2, '0')}:00`);
const ahead = { times, tempC: [18, 17, 16, 15, 16, 18, 19, 20], precipitationProbability: [0, 10, 40, 80, 60, 20, 0, 0] };

describe('popSkyChart', () => {
  it('draws the mock line: eight points 4 pt in from the ends, 4 pt from the top, 12 pt over the foot', () => {
    const c = popSkyChart(ahead)!;
    expect(c.points).toHaveLength(8);
    expect(c.points[0].x).toBeCloseTo(4);
    expect(c.points[7].x).toBeCloseTo(176);
    // Mock: y = 4 + (21 - t) / 7 * 20.
    expect(c.points[0].y).toBeCloseTo(4 + (3 / 7) * 20);
    expect(c.points[3].y).toBeCloseTo(4 + (6 / 7) * 20);
    expect(c.points[7].y).toBeCloseTo(4 + (1 / 7) * 20);
  });

  it('puts the rain band over the rainy hours, 8 pt past each end, 25 pt tall', () => {
    const c = popSkyChart(ahead)!;
    const x = (i: number) => 4 + (172 * i) / 7;
    expect(c.band!.x).toBeCloseTo(x(2) - 8);
    expect(c.band!.width).toBeCloseTo(x(4) - x(2) + 16);
    expect(c.band!.height).toBe(25);
    expect(c.rainX).toBeCloseTo((x(2) + x(4)) / 2);
  });

  it('labels the last hour as the mock does', () => {
    expect(popSkyChart(ahead)!.end).toMatchObject({ hour: '3p', tempC: 20 });
    expect(popSkyHour('2026-12-09T00:00')).toBe('12a');
    expect(popSkyHour('2026-12-09T12:00')).toBe('12p');
  });

  it('leaves out the band on a dry day, and the chart with under two hours', () => {
    expect(popSkyChart({ ...ahead, precipitationProbability: ahead.precipitationProbability.map(() => 0) })!.band).toBeNull();
    expect(popSkyChart({ times: times.slice(0, 1), tempC: [18], precipitationProbability: [0] })).toBeNull();
    expect(popSkyChart(undefined)).toBeNull();
  });
});

describe('popSkyChart edge cases', () => {
  const times = Array.from({ length: 8 }, (_, i) => `2026-12-08T${String(15 + i).padStart(2, '0')}:00`);
  it('skips hours with no temperature instead of drawing them at 0', () => {
    const tempC = [18, null, 16, 15, 16, 18, 19, null] as unknown as number[];
    const c = popSkyChart({ times, tempC, precipitationProbability: [] })!;
    expect(c.points).toHaveLength(6);
    expect(c.points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
    expect(c.end.tempC).toBe(19);
  });
  it('is null with fewer than two real temperatures', () => {
    expect(popSkyChart({ times, tempC: [18, null] as unknown as number[], precipitationProbability: [] })).toBeNull();
  });
  it('keeps the rain band inside the chart and drops the label next to an end label', () => {
    const c = popSkyChart({ times, tempC: [18, 17, 16, 15, 16, 18, 19, 20], precipitationProbability: [90, 0, 0, 0, 0, 0, 0, 0] })!;
    expect(c.band!.x).toBeGreaterThanOrEqual(0);
    expect(c.rainX).toBeNull();
  });
});

describe('popSkyChartWidth', () => {
  it('is the mock width on the mock header and gives up room on narrower ones', () => {
    expect(popSkyChartWidth(372)).toBe(180);
    expect(popSkyChartWidth(420)).toBe(180);
    expect(popSkyChartWidth(330)).toBe(138);
    expect(popSkyChartWidth(330, 20)).toBe(118);
    expect(popSkyChartWidth(200, 40)).toBe(96);
    expect(popSkyChartWidth(0)).toBe(180);
  });
});
