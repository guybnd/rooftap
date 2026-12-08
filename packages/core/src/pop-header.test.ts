import { describe, expect, it } from 'vitest';
import { POP_HEADER, popHeaderCorrection, popHeaderLabelWiden, popHeaderLineOpacity, popHeaderMockMove, popHeaderMove, popHeaderProgress } from './pop-header';


describe('pop header shrink', () => {
  it('folds over the scroll it is given and stops at both ends', () => {
    expect(popHeaderProgress(-30, 206)).toBe(0);
    expect(popHeaderProgress(103, 206)).toBe(0.5);
    expect(popHeaderProgress(400, 206)).toBe(1);
    expect(popHeaderProgress(50, 0)).toBe(0);
  });

  it('ends each part where the mock does', () => {
    expect(popHeaderMockMove('num', 1)).toMatchObject({ x: 2, y: -56, scale: 0.4 });
    expect(popHeaderMockMove('label', 1)).toMatchObject({ x: 46, y: -142, scale: 0.62 });
    expect(popHeaderMockMove('label', 0.25)).toMatchObject({ x: 64, y: -26 });
    expect(popHeaderMockMove('sky', 1)).toMatchObject({ x: 69, y: -93, scale: 0.6 });
    expect(popHeaderMockMove('meter', 1).y).toBe(-164);
    expect(popHeaderMockMove('chips', 0.3).opacity).toBe(0);
    expect(popHeaderMockMove('fade', 0).opacity).toBe(1);
    expect(popHeaderLineOpacity(0.7)).toBe(0);
    expect(popHeaderLineOpacity(1)).toBe(1);
  });

  it('adds nothing to the mock when the app is laid out like the mock', () => {
    for (const part of ['num', 'label', 'meter'] as const) {
      const m = POP_HEADER[part];
      const fix = popHeaderCorrection(part, { x: m.x, y: m.y, width: 50 }, 36);
      expect(fix.x).toBeCloseTo(0, 5);
      expect(fix.y).toBeCloseTo(0, 5);
    }
    const sky = popHeaderCorrection('sky', { x: 220, y: 131, width: 172 }, 36);
    expect(Math.abs(sky.x)).toBeLessThan(0.5);
    expect(sky.y).toBeCloseTo(0, 5);
  });

  it('lands a part placed elsewhere at the mock end, measured from the status bar', () => {
    const place = { x: 4, y: 40, width: 56 };
    const end = popHeaderMove('num', 1, popHeaderCorrection('num', place, -16));
    // mock end: 4 px under the status bar, 2 px in from where it started
    expect(place.y + end.y).toBeCloseTo(-16 + 4, 5);
    expect(place.x + end.x).toBeCloseTo(4 + 2, 5);
    const sky = { x: 200, y: 30, width: 150 };
    const skyEnd = popHeaderMove('sky', 1, popHeaderCorrection('sky', sky, -16));
    // the weather keeps its right edge as it shrinks to 0.6
    expect(sky.x + skyEnd.x + 0.6 * sky.width).toBeCloseTo(sky.x + sky.width, 5);
    expect(sky.y + skyEnd.y).toBeCloseTo(-16 + 2, 5);
  });

  it('keeps the mock gap between a two-digit count and the label', () => {
    expect(popHeaderLabelWiden(56)).toBe(0);
    expect(popHeaderLabelWiden(40)).toBe(0);
    expect(popHeaderLabelWiden(106)).toBeCloseTo(20, 5);
  });
});
