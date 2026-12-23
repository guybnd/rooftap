import { describe, expect, it } from 'vitest';
import { boxDrop, boxLine, fieldLine, hasUnevenCorners } from './ink-line';
import { splitBox, splitSticker } from './pop-drop';

const UNEVEN = { borderTopLeftRadius: 22, borderTopRightRadius: 26, borderBottomRightRadius: 20, borderBottomLeftRadius: 28 };
const PIXEL = 2.625;

describe('boxLine', () => {
  it('draws an uneven box with an outline just inside its edge on Android, and keeps the content inset', () => {
    const style = boxLine(2.5, '#161616', UNEVEN, PIXEL);
    expect(style).toMatchObject({ ...UNEVEN, borderWidth: 2.5, borderColor: 'transparent', outlineWidth: 2.5, outlineColor: '#161616', outlineStyle: 'solid' });
    // OutlineDrawable strokes a rect `width / 2 + offset - 0.8 px` outside the box: half the line in, so the line ends at the edge.
    const strokedInside = -(2.5 / 2 + (style.outlineOffset as number) - 0.8 / PIXEL);
    expect(strokedInside).toBeCloseTo(2.5 / 2, 6);
  });

  it('keeps the plain border on an even box, and off Android', () => {
    expect(boxLine(2, '#000', { borderRadius: 16 }, PIXEL)).toEqual({ borderWidth: 2, borderColor: '#000', borderRadius: 16 });
    expect(boxLine(2, '#000', UNEVEN, null)).toEqual({ borderWidth: 2, borderColor: '#000', ...UNEVEN });
  });

  it('reads corners set one by one, or on top of one radius', () => {
    expect(hasUnevenCorners({})).toBe(false);
    expect(hasUnevenCorners({ borderRadius: 8, borderTopLeftRadius: 8 })).toBe(false);
    expect(hasUnevenCorners({ borderRadius: 8, borderTopLeftRadius: 0 })).toBe(true);
    expect(hasUnevenCorners({ borderTopLeftRadius: 4 })).toBe(true);
  });
});

describe('boxDrop', () => {
  const drop = { dx: 5, dy: 6, color: '#161616' };

  it('strokes a band inside the drop\'s own edge on Android, wide enough for all of it that shows', () => {
    const style = boxDrop(drop, UNEVEN, -2.5, PIXEL);
    expect(style).toMatchObject({ ...UNEVEN, left: 2.5, top: 3.5, right: -7.5, bottom: -8.5, outlineColor: '#161616' });
    expect(style.boxShadow).toBeUndefined();
    expect(style.outlineWidth as number).toBeGreaterThan(Math.hypot(5, 6));
    expect((style.outlineOffset as number) + (style.outlineWidth as number)).toBeCloseTo(0.8 / PIXEL, 6);
  });

  it('keeps the plain shadow on an even box, on corners too tight for the band, and off Android', () => {
    const shadow = '5px 6px 0px 0px #161616';
    expect(boxDrop(drop, { borderRadius: 16 }, 0, PIXEL)).toEqual({ borderRadius: 16, boxShadow: shadow });
    expect(boxDrop(drop, { ...UNEVEN, borderTopLeftRadius: 4 }, 0, PIXEL).boxShadow).toBe(shadow);
    expect(boxDrop(drop, UNEVEN, 0, null)).toEqual({ ...UNEVEN, boxShadow: shadow });
  });
});

describe('a box that cannot wear the outline', () => {
  it('gives a text field its plain border back, wherever the line is in its styles', () => {
    const plain = { borderWidth: 2.5, borderColor: '#161616', ...UNEVEN };
    expect(fieldLine([[{ ...boxLine(2.5, '#161616', UNEVEN, PIXEL), backgroundColor: '#fff' }, { minHeight: 44 }], undefined, { color: 'red' }])).toEqual([[{ ...plain, backgroundColor: '#fff' }, { minHeight: 44 }], undefined, { color: 'red' }]);
    const block = { color: 'red' };
    expect(fieldLine(block)).toBe(block);
  });

  it('gets the plain border for a dashed line, and the cut-out shadow when it rests half see-through', () => {
    expect(boxLine(2.5, '#161616', UNEVEN, null)).not.toHaveProperty('outlineWidth');
    expect(boxDrop({ dx: 3, dy: 4, color: '#161616' }, UNEVEN, -2.5, null)).toEqual({ ...UNEVEN, boxShadow: '3px 4px 0px 0px #161616' });
  });
});

describe('a pressed sticker keeps the line on its face', () => {
  const style = { ...boxLine(2.5, '#161616', UNEVEN, PIXEL), backgroundColor: '#fff', boxShadow: '5px 6px 0px 0px #161616', padding: 8 };

  it('splitSticker moves the outline to the face, so the box under it paints nothing', () => {
    const { face, box } = splitSticker(style);
    expect(face).toMatchObject({ outlineWidth: 2.5, outlineColor: '#161616', outlineStyle: 'solid', borderWidth: 2.5 });
    expect(Object.keys(box).filter((key) => key.startsWith('outline'))).toEqual([]);
    expect(box).toMatchObject({ borderWidth: 2.5, padding: 8 });
  });

  it('splitBox keeps it on the face with the rest', () => {
    expect(splitBox(style).face).toMatchObject({ outlineWidth: 2.5, outlineColor: '#161616' });
  });
});
