// Each sticker moved onto `stickerStyle` keeps the look it had: these are
// the styles the screens wrote by hand before (Dec 7 2026).
import { describe, expect, it } from 'vitest';
import { POP_LOOKS } from '@homeup/core';
import { stickerStyle } from './sticker-style';

const INK = '#161616';
const NIGHT_INK = '#1A0B3A';
const PINK = '#FF7FC0';

describe('stickerStyle', () => {
  it('is a white pill with an ink outline and a 3x4 drop by default', () => {
    expect(stickerStyle({}, POP_LOOKS.day)).toEqual({ borderWidth: 2.5, borderColor: INK, borderRadius: 999, boxShadow: `3px 4px 0px 0px ${INK}` });
  });

  it('draws the tab bar as it was', () => {
    expect(stickerStyle({ fill: '#abc', drop: 'l', tone: 'glow', shape: 24 }, POP_LOOKS.day)).toEqual({
      borderWidth: 2.5, borderColor: INK, backgroundColor: '#abc', borderRadius: 24, boxShadow: `4px 5px 0px 0px ${INK}`,
    });
    expect(stickerStyle({ fill: '#abc', drop: 'l', tone: 'glow', shape: 24 }, POP_LOOKS.night)).toEqual({
      borderWidth: 2.5, borderColor: NIGHT_INK, backgroundColor: '#abc', borderRadius: 24, boxShadow: `4px 5px 0px 0px ${PINK}`,
    });
  });

  it('draws the + button as it was', () => {
    expect(stickerStyle({ fill: '#FFC93D', drop: [3, 5], tone: 'glow', shape: 24 }, POP_LOOKS.night)).toEqual({
      backgroundColor: '#FFC93D', borderWidth: 2.5, borderColor: NIGHT_INK, borderRadius: 24, boxShadow: `3px 5px 0px 0px ${PINK}`,
    });
  });

  it('keeps a given ink for the drop unless told otherwise', () => {
    expect(stickerStyle({ ink: '#123', line: 2, drop: 's' }, POP_LOOKS.night)).toEqual({ borderWidth: 2, borderColor: '#123', borderRadius: 999, boxShadow: '2px 3px 0px 0px #123' });
    expect(stickerStyle({ ink: '#123', dropColor: '#f00', shape: 'none' }, POP_LOOKS.day)).toEqual({ borderWidth: 2.5, borderColor: '#123', boxShadow: '3px 4px 0px 0px #f00' });
  });

  it('lies flat with no drop, and takes corners as a style', () => {
    const corners = { borderTopLeftRadius: 1, borderTopRightRadius: 2, borderBottomRightRadius: 3, borderBottomLeftRadius: 4 };
    expect(stickerStyle({ drop: 'none', shape: corners, line: 0 }, POP_LOOKS.day)).toEqual({ ...corners, boxShadow: 'none' });
  });
});

describe('stickerStyle, soft (Graphite)', () => {
  const REST = 'inset 0 1px 0 rgba(255,255,255,0.11), inset 0 0 0 1px rgba(255,255,255,0.045), 0 1px 1px rgba(0,0,0,0.7), 0 3px 8px rgba(0,0,0,0.5)';

  it('draws no outline and the mock resting shadow for every size', () => {
    expect(stickerStyle({ kind: 'soft', fill: '#1D1D21', shape: 24 }, POP_LOOKS.night)).toEqual({ backgroundColor: '#1D1D21', borderRadius: 24, boxShadow: REST });
    expect(stickerStyle({ kind: 'soft', drop: 'xl' }, POP_LOOKS.day)).toEqual({ borderRadius: 999, boxShadow: REST });
  });

  it('keeps an outline only when it is asked for, and lies flat with no drop', () => {
    expect(stickerStyle({ kind: 'soft', line: 1, ink: '#333', drop: 'none', shape: 'none' }, POP_LOOKS.night)).toEqual({ borderWidth: 1, borderColor: '#333', boxShadow: 'none' });
  });
});
