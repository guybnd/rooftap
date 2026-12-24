import { describe, expect, it } from 'vitest';
import { DROP_STRIP, dropActionOf, dropActionPlace, dropStrip } from './drop-strip';

const phone = { left: 0, width: 390, top: 0 };

describe('where the tiles are (HOUP-1136)', () => {
  it('four fill the phone, with the pick page’s gaps', () => {
    const strip = dropStrip(['share', 'remind', 'justMe', 'bin'], phone)!;
    expect(strip.places.map((p) => p.id)).toEqual(['s:share', 's:remind', 's:justMe', 's:bin']);
    const [first, second, , last] = strip.places;
    expect(first).toMatchObject({ x: 10, y: 12, w: (390 - 24 - 27) / 4, h: 64 });
    expect(second.x - first.x - first.w).toBeCloseTo(9);
    expect(last.x + last.w).toBeCloseTo(390 - 14);
  });

  it('one or two stay as wide as a third, in the middle', () => {
    const [bin] = dropStrip(['bin'], phone)!.places;
    expect(bin.w).toBeCloseTo((390 - 24 - 18) / 3);
    expect(bin.x + bin.w / 2).toBeCloseTo((10 + 390 - 14) / 2);
  });

  it('on a wide page the strip stays phone sized, over the page and not the window', () => {
    const { places } = dropStrip(['share', 'remind', 'justMe', 'bin'], { left: 240, width: 1200, top: 0 })!;
    expect(places[3].x + places[3].w - places[0].x).toBeCloseTo(DROP_STRIP.most);
    expect(places[0].x).toBeGreaterThan(600);
  });

  it('nothing to do draws nothing, and a folder is no action', () => {
    expect(dropStrip([], phone)).toBeNull();
    expect(dropActionOf(dropActionPlace('bin'))).toBe('bin');
    expect(dropActionOf('p:tax')).toBeNull();
    expect(dropActionOf(null)).toBeNull();
  });
});
