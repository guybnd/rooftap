import { describe, expect, it } from 'vitest';
import { GRAPHITE_SWIPE } from './graphite-theme';
import { POP_PEEL_FOLD, popPeelFoldAt } from './pop-motion';
import { SWIPE_INTENT, swipeIntent } from './swipe-intent';

describe('swipeIntent (HOUP-1163)', () => {
  it('reads a sideways drag as a swipe, either way', () => {
    expect(swipeIntent(20, 4)).toBe('swipe');
    expect(swipeIntent(-20, -4)).toBe('swipe');
  });
  it('reads a slanted drag as a scroll, also when one event covers both limits', () => {
    expect(swipeIntent(9, 12)).toBe('scroll');
    expect(swipeIntent(40, 40)).toBe('scroll');
  });
  it('waits while the drag is too short to tell', () => {
    expect(swipeIntent(SWIPE_INTENT.startPx - 1, 2)).toBeNull();
  });
});

describe('every theme arms at the same pull', () => {
  it('Graphite uses the shared line', () => expect(GRAPHITE_SWIPE.threshold).toBe(SWIPE_INTENT.armPx));
  it('Pop shows the first command before it arms, and lands the second well after', () => {
    const fs = [82, 160];
    expect(POP_PEEL_FOLD.armPx).toBe(SWIPE_INTENT.armPx);
    expect(popPeelFoldAt(POP_PEEL_FOLD.showPx, fs, 176)).toBe(82);
    expect(popPeelFoldAt(POP_PEEL_FOLD.armPx, fs, 176)).toBeLessThan(160);
    expect(popPeelFoldAt(POP_PEEL_FOLD.showPx + POP_PEEL_FOLD.nextPx, fs, 176)).toBeCloseTo(160);
    expect(POP_PEEL_FOLD.showPx + POP_PEEL_FOLD.nextPx - POP_PEEL_FOLD.armPx).toBeGreaterThanOrEqual(70);
  });
});
