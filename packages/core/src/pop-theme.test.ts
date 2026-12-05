import { describe, expect, it } from 'vitest';
import { oklch } from 'culori';
import { SECTION_HUE_IDS } from './section-hues';
import { POP_PAGES, VAPOR, isWarmHue, popDeepShade, popMarker, popMarkerSvg, popPage, popTile, popTints, vaporName } from './pop-theme';

const HEX = /^#[0-9A-F]{6}$/;
const lightness = (hex: string) => oklch(hex)?.l ?? 0;

describe('Pop theme', () => {
  it('keeps the four approved page sets', () => {
    expect(POP_PAGES.coral).toEqual({ page: '#FF5A6E', accent: '#C4F030', ground: '#12C4A4', button: '#FF5A6E' });
    expect(POP_PAGES.lilac.accent).toBe('#F5EE22');
    expect(POP_PAGES.mint.accent).toBe('#FF4FA3');
    expect(POP_PAGES.sun.button).toBe('#7A5CFF');
  });

  it('gives every hue, and a custom colour, a full set of colours', () => {
    for (const hue of [...SECTION_HUE_IDS, '#3366ff' as const, '#ff9900' as const]) {
      const page = popPage(hue);
      for (const v of Object.values(page)) expect(v, hue).toMatch(HEX);
      for (const v of Object.values(popTile(hue))) expect(v, hue).toMatch(HEX);
      for (const v of Object.values(popTints(page))) expect(v, hue).toMatch(HEX);
    }
  });

  it('never draws brown: warm hues get ink shadows and ink glyphs, cool tints', () => {
    // Audit pick shadow A: a shadow is a deep shade of its own fill, or ink
    // where a deep shade would go brown (warm or neutral fills).
    for (const hue of SECTION_HUE_IDS) {
      const tile = popTile(hue);
      if (isWarmHue(tile.cardFill)) expect(tile.cardShadow, hue).toBe('#161616');
      else expect(isWarmHue(tile.cardShadow) && tile.cardShadow !== '#161616', hue).toBe(false);
      expect(lightness(tile.cardShadow), hue).toBeLessThan(lightness(tile.cardFill));
    }
    expect(popTile('sun').glyph).toBe('#161616');
    expect(popTile('peach').glyph).toBe('#161616');
    // A yellow or orange page sits on cool ground and buttons.
    expect(isWarmHue(POP_PAGES.sun.button)).toBe(false);
    expect(isWarmHue(POP_PAGES.peach.ground)).toBe(false);
    expect(isWarmHue(popPage('#ff9900').button)).toBe(false);
  });

  it('draws the same marker for the same seed, a different one for another', () => {
    const a = popMarker(5, 3);
    expect(popMarker(5, 3)).toEqual(a);
    expect(a.paths).toHaveLength(3);
    expect(popMarker(6, 3)).not.toEqual(a);
    expect(popMarkerSvg(a)).toContain('preserveAspectRatio="none"');
  });
});

describe('Vapor (Pop night)', () => {
  it('maps hues to the five night colours', () => {
    expect(vaporName('#FF5A6E')).toBe('pink');
    expect(vaporName('#FFC21F')).toBe('lemon');
    expect(vaporName('#22C46A')).toBe('mint');
    expect(vaporName('#3B9CFF')).toBe('cyan');
    expect(vaporName('#8B6CF6')).toBe('lavender');
    expect(vaporName('#808080')).toBe('cyan');
  });
  it('paints night pages, tints and tiles from the five colours', () => {
    const page = popPage('sun', true);
    expect(page.night).toBe(true);
    const t = popTints(page);
    expect(t.ground).toBe(VAPOR.ground);
    expect(t.buttonFill).toBe(VAPOR.cyan);
    // Lemon pages get a pink label stroke, never a deep yellow.
    expect(isWarmHue(t.markLabel) && oklch(t.markLabel)!.h! > 40).toBe(false);
    const tile = popTile('mint', true);
    expect(tile.cardFill).toBe(VAPOR.mint);
    expect(tile.cardShadow).toBe(popDeepShade(VAPOR.mint, VAPOR.ink));
    expect(tile.glyph).toBe(VAPOR.ink);
  });
});
