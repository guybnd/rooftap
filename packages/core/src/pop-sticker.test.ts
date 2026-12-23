import { describe, expect, it } from 'vitest';
import { POP_DROPS, POP_INK, POP_LOOKS, popDropCssVars, popDropOffset, popDropShadow, popTone } from './index';

describe('pop stickers', () => {
  it('names the two Hearth drops: 3x4 for a sticker, 5x6 for a card', () => {
    expect(POP_DROPS.m).toEqual([3, 4]);
    expect(POP_DROPS.xl).toEqual([5, 6]);
  });

  it('writes a drop as one hard shadow', () => {
    expect(popDropShadow('m', POP_INK)).toBe('3px 4px 0px 0px #161616');
    expect(popDropShadow('in', '#000')).toBe('1px 1px 0px 0px #000');
    expect(popDropShadow('l', '#000', 0.5)).toBe('2px 2.5px 0px 0px #000');
    expect(popDropShadow('none', POP_INK)).toBe('none');
    expect(popDropOffset('s')).toEqual([2, 3]);
  });

  it('gives each tone its day and night colour', () => {
    expect(popTone('ink', POP_LOOKS.day)).toBe(POP_INK);
    expect(popTone('ink', POP_LOOKS.night)).toBe(POP_LOOKS.night.ink);
    expect(popTone('glow', POP_LOOKS.day)).toBe(POP_INK);
    expect(popTone('glow', POP_LOOKS.night)).toBe(POP_LOOKS.night.blocks.pink);
  });

  it('hands the web the same sizes', () => {
    expect(popDropCssVars()).toContain('--pop-drop-m:3px 4px');
    expect(popDropCssVars()).toContain('--pop-drop-xxl:6px 7px');
    expect(popDropCssVars()).toContain('--pop-drop-s-x:2px;--pop-drop-s-y:3px');
  });
});
