import { describe, expect, it } from 'vitest';
import { oklch } from 'culori';
import { SECTION_HUE_IDS } from './section-hues';
import { POP_LOOKS } from './pop-look';
import { POP_INK, POP_PAGES, popBlockName, isSkyDark, isWarmHue, popDeepShade, popMarker, popMarkerSvg, popPage, popSkyFill, popSkyName, popSkyWash, popTile, popTints, popTipSky, taskDueTone } from './pop-theme';

/** The night look's colours under short names. */
const NIGHT = POP_LOOKS.night;
const VAPOR = { ...NIGHT, ...NIGHT.blocks, sub: NIGHT.textSoft };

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
      const { look, ...colours } = page;
      expect(look).toBe(POP_LOOKS.day);
      for (const v of Object.values(colours)) expect(v, hue).toMatch(HEX);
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
    expect(popBlockName('#FF5A6E')).toBe('pink');
    expect(popBlockName('#FFC21F')).toBe('lemon');
    expect(popBlockName('#22C46A')).toBe('mint');
    expect(popBlockName('#3B9CFF')).toBe('cyan');
    expect(popBlockName('#8B6CF6')).toBe('lavender');
    expect(popBlockName('#808080')).toBe('cyan');
  });
  it('paints night pages, tints and tiles from the five colours', () => {
    const page = popPage('sun', NIGHT);
    expect(page.look).toBe(NIGHT);
    const t = popTints(page);
    expect(t.ground).toBe(VAPOR.ground);
    expect(t.buttonFill).toBe(VAPOR.cyan);
    // Lemon pages get a pink label stroke, never a deep yellow.
    expect(isWarmHue(t.markLabel) && oklch(t.markLabel)!.h! > 40).toBe(false);
    const tile = popTile('mint', NIGHT);
    expect(tile.cardFill).toBe(VAPOR.mint);
    expect(tile.cardShadow).toBe(popDeepShade(VAPOR.mint, VAPOR.ink));
    expect(tile.glyph).toBe(VAPOR.ink);
  });
});

describe('Pop Home header sky colours', () => {
  it('wears the colour of the sky', () => {
    expect(popSkyName(0)).toBe('sun');
    expect(popSkyName(3)).toBe('cloud');
    expect(popSkyName(61)).toBe('rain');
    expect(popSkyName(95, true)).toBe('rain');
    expect(popSkyName(73)).toBe('snow');
    expect(popSkyName(0, true)).toBe('night');
  });

  it('counts before dawn and after sunset as dark', () => {
    const at = (h: number, m = 0) => new Date(2026, 11, 6, h, m);
    expect(isSkyDark('2026-12-06T19:58', at(2))).toBe(true);
    expect(isSkyDark('2026-12-06T19:58', at(12))).toBe(false);
    expect(isSkyDark('2026-12-06T19:58', at(19, 58))).toBe(true);
    expect(isSkyDark(undefined, at(12))).toBe(false);
  });

  it('gives a warm fill an ink shadow and a cool fill its own deep shade', () => {
    expect(popSkyFill('sun').shadow).toBe(POP_INK);
    expect(popSkyFill('rain').shadow).not.toBe(POP_INK);
    expect(popSkyFill('rain', NIGHT)).toEqual({ fill: VAPOR.cyan, shadow: VAPOR.ink });
    expect(popTipSky('uv')).toBe('sun');
    expect(popTipSky('sunset')).toBe('sunset');
  });
});

describe('taskDueTone', () => {
  it('is late before today, today on it, and null later or undated', () => {
    expect(taskDueTone('2026-12-06', '2026-12-07')).toBe('late');
    expect(taskDueTone('2026-12-07', '2026-12-07')).toBe('today');
    expect(taskDueTone('2026-12-08', '2026-12-07')).toBeNull();
    expect(taskDueTone(null, '2026-12-07')).toBeNull();
  });
});

describe('popSkyWash (round 4 "Soft" band, HOUP-883)', () => {
  it('washes the sky colour toward white by day, as the mock (#B8DCFF to about #E3F0FF)', () => {
    expect(popSkyWash('cloud')).toBe('#E3F1FF');
    expect(popSkyWash('sun')).toBe('#FFF5C2');
  });
  it('is the night sky colour at a low opacity at night', () => {
    expect(popSkyWash('cloud', NIGHT)).toMatch(/^#[0-9A-F]{6}33$/);
  });
});

describe('popTile cache (HOUP-1043)', () => {
  it('hands back the same frozen object for the same hue and look, and a different one per look', () => {
    const day = popTile(SECTION_HUE_IDS[0]);
    expect(popTile(SECTION_HUE_IDS[0])).toBe(day);
    expect(Object.isFrozen(day)).toBe(true);
    expect(popTile(SECTION_HUE_IDS[0], NIGHT)).not.toBe(day);
    expect(popTile(SECTION_HUE_IDS[0], NIGHT)).toBe(popTile(SECTION_HUE_IDS[0], NIGHT));
    expect(popTile('#3366ff')).toBe(popTile('#3366ff'));
  });
});
