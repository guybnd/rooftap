import { describe, expect, it } from 'vitest';
import { cornersOf, flattenKeeping, hardShadow, parseHardShadow, splitBox, splitSticker } from './pop-drop';

describe('parseHardShadow', () => {
  it('reads one hard shadow', () => {
    expect(parseHardShadow('3px 4px 0px 0px #161616')).toEqual({ dx: 3, dy: 4, color: '#161616' });
    expect(parseHardShadow('5px 6px 0 0 rgba(22, 22, 22, 0.9)')).toEqual({ dx: 5, dy: 6, color: 'rgba(22, 22, 22, 0.9)' });
    expect(parseHardShadow('2.5px 3px 0px 0px rgb(26 11 58)')).toEqual({ dx: 2.5, dy: 3, color: 'rgb(26 11 58)' });
  });

  it('leaves anything else alone', () => {
    expect(parseHardShadow('none')).toBeNull();
    expect(parseHardShadow(undefined)).toBeNull();
    expect(parseHardShadow([{ offsetX: 3, offsetY: 4 }])).toBeNull();
    // Blurred or spread: a soft shadow, not a drop to sink onto.
    expect(parseHardShadow('0px 2px 8px 0px rgba(0, 0, 0, 0.2)')).toBeNull();
    expect(parseHardShadow('3px 4px 0px 2px #161616')).toBeNull();
    // Several shadows (a list row's edge of its group's drop).
    expect(parseHardShadow('5px 2px 0px 0px #161616, 5px 6px 0px 0px #161616')).toBeNull();
    expect(parseHardShadow('5px 2px 0px 0px rgba(1, 2, 3, 0.5), 5px 6px 0px 0px rgba(1, 2, 3, 0.5)')).toBeNull();
    expect(parseHardShadow('0px 0px 0px 0px #161616')).toBeNull();
  });
});

describe('hardShadow', () => {
  it('writes a drop back as the shadow it was read from', () => {
    for (const shadow of ['3px 4px 0px 0px #161616', '5px 6px 0px 0px rgba(22, 22, 22, 0.9)', '2.5px 3px 0px 0px rgb(26 11 58)']) {
      expect(hardShadow(parseHardShadow(shadow)!)).toBe(shadow);
    }
  });
});

describe('flattenKeeping', () => {
  it('merges nested styles, later ones winning, and keeps keyless entries as they are', () => {
    const vars = {};
    const { flat, kept } = flattenKeeping([{ padding: 4, backgroundColor: 'red' }, null, [[{ backgroundColor: 'blue' }, vars]], undefined, false]);
    expect(flat).toEqual({ padding: 4, backgroundColor: 'blue' });
    expect(kept).toHaveLength(1);
    expect(kept[0]).toBe(vars);
  });

  it('takes a single object or nothing', () => {
    expect(flattenKeeping({ margin: 2 }).flat).toEqual({ margin: 2 });
    expect(flattenKeeping(undefined)).toEqual({ flat: {}, kept: [] });
  });
});

describe('splitSticker', () => {
  const sticker = { borderWidth: 2.5, borderColor: '#161616', borderRadius: 999, backgroundColor: '#FFE566', boxShadow: '3px 4px 0px 0px #161616', paddingHorizontal: 12, height: 36 };

  it('moves the fill and outline to the face, the shadow to the drop, and keeps the layout on a box that paints nothing', () => {
    const parts = splitSticker(sticker);
    expect(parts.drop).toEqual({ dx: 3, dy: 4, color: '#161616' });
    expect(parts.outline).toBe(2.5);
    expect(parts.face).toEqual({ borderRadius: 999, backgroundColor: '#FFE566', borderColor: '#161616', borderWidth: 2.5 });
    expect(parts.corners).toEqual({ borderRadius: 999 });
    expect(parts.box).toEqual({
      // The outline's width stays, so the label keeps its inset.
      borderWidth: 2.5,
      borderRadius: 999,
      paddingHorizontal: 12,
      height: 36,
      backgroundColor: 'transparent',
      borderColor: 'transparent',
      boxShadow: 'none',
    });
  });

  it('has no drop for a flat sticker', () => {
    expect(splitSticker({ ...sticker, boxShadow: 'none' }).drop).toBeNull();
    expect(splitSticker(undefined).drop).toBeNull();
  });

  it('keeps a dashed outline on the face', () => {
    expect(splitSticker({ ...sticker, borderStyle: 'dashed' }).face.borderStyle).toBe('dashed');
  });
});

describe('splitBox', () => {
  it('keeps the whole style on the face but its shadow', () => {
    const card = { borderWidth: 2, borderColor: '#161616', borderTopLeftRadius: 22, borderTopRightRadius: 26, backgroundColor: '#fff', boxShadow: '5px 6px 0px 0px #161616', overflow: 'hidden' };
    const { drop, face, corners } = splitBox(card);
    expect(drop).toEqual({ dx: 5, dy: 6, color: '#161616' });
    expect(face).toEqual({ ...card, boxShadow: 'none' });
    expect(corners).toEqual({ borderTopLeftRadius: 22, borderTopRightRadius: 26 });
  });

  it('leaves a flat box as it is', () => {
    const panel = { backgroundColor: '#300D55', boxShadow: 'none', borderRadius: 16 };
    const { drop, face } = splitBox(panel);
    expect(drop).toBeNull();
    expect(face).toEqual(panel);
    expect(splitBox(undefined)).toEqual({ drop: null, face: {}, corners: {} });
  });
});

describe('cornersOf', () => {
  it('picks the radii', () => {
    expect(cornersOf({ borderRadius: 16, padding: 3 })).toEqual({ borderRadius: 16 });
    expect(cornersOf(null)).toEqual({});
  });
});
