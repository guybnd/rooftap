import { describe, expect, it } from 'vitest';
import { SKELETON, skeletonInk, skeletonRowWidths } from './skeleton';

describe('skeleton', () => {
  it('keeps the pick page values', () => {
    expect(SKELETON.showAfterMs).toBe(150);
    expect(SKELETON.breathMs).toBe(1200);
    expect(SKELETON.breathTo).toBe(0.45);
    expect(skeletonRowWidths(0)).toEqual({ title: 76, sub: 51 });
    expect(skeletonRowWidths(3)).toEqual({ title: 67, sub: 45 });
  });

  it('cycles row widths from the top', () => {
    expect(skeletonRowWidths(4)).toEqual(skeletonRowWidths(0));
    expect(skeletonRowWidths(-2)).toEqual(skeletonRowWidths(0));
  });

  it('tints the theme ink', () => {
    expect(skeletonInk('#161616', 0.12)).toBe('rgba(22, 22, 22, 0.12)');
    expect(skeletonInk('#FFFFFF', 0.35)).toBe('rgba(255, 255, 255, 0.35)');
    expect(skeletonInk('oklch(0.2 0 0)', 0.1)).toBe('rgba(22, 22, 22, 0.1)');
  });
});
