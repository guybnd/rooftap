import { describe, expect, it } from 'vitest';
import { METER_MAX_STRIPES, meterStripeCount } from './meter-stripes';

// Where stripe i's left reach sits, as meter-track lays it out (see meter-stripes.ts).
function leftEdge(i: number, height: number): number {
  const angle = (35 * Math.PI) / 180;
  const rowHeight = height - 4 + 12;
  const reach = (rowHeight / 2) * Math.sin(angle) + 0.75 * Math.cos(angle);
  return -6 + 0.75 + i * 5.5 - reach;
}

describe('meterStripeCount', () => {
  it('draws about a dozen stripes on a 52dp row meter', () => {
    expect(meterStripeCount(52, 12)).toBe(12);
  });

  it('always reaches past the right edge, so the visible hatch is the same as with every stripe', () => {
    for (const height of [10, 12, 16]) {
      for (let width = 8; width <= 480; width += 7) {
        const n = meterStripeCount(width, height);
        // The first stripe it leaves out starts past the track's inside.
        expect(leftEdge(n, height)).toBeGreaterThanOrEqual(width - 4);
      }
    }
  });

  it('never draws more than the old fixed count, and falls back to it before layout', () => {
    expect(meterStripeCount(2000, 12)).toBe(METER_MAX_STRIPES);
    expect(meterStripeCount(0, 0)).toBe(METER_MAX_STRIPES);
    expect(meterStripeCount(Number.NaN, 12)).toBe(METER_MAX_STRIPES);
  });
});
