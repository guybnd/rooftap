import { wcagContrast } from 'culori';
import { describe, expect, it } from 'vitest';
import { POP_LOOKS } from './pop-look';
import type { HueScheme } from './section-hues';
import { TILE_COLOURS, TILE_TONES, tilePaint } from './tile-colours';

describe('tilePaint', () => {
  it.each(TILE_COLOURS)('%s carries ink text on both Pop looks and has its own fill', (colour) => {
    for (const look of [POP_LOOKS.day, POP_LOOKS.night]) {
      const paint = tilePaint(colour, { look, scheme: look.dark ? 'dark' : 'light' });
      expect(paint.fill).toMatch(/^#[0-9A-F]{6}$/i);
      expect(wcagContrast(paint.fill, paint.text!)).toBeGreaterThan(4.5);
      const others = TILE_COLOURS.filter((c) => c !== colour).map((c) => tilePaint(c, { look, scheme: 'dark' }).fill);
      expect(others).not.toContain(paint.fill);
    }
  });

  it.each(['light', 'dark', 'ink', 'graphite', 'sorbet-day', 'sorbet-night', 'lavender-day', 'lavender-night'] as const satisfies readonly HueScheme[])('draws from the shared hues where the theme has no Pop look (%s)', (scheme) => {
    for (const colour of TILE_COLOURS) {
      const paint = tilePaint(colour, { look: null, scheme });
      // Enough for a picture. Small text needs 4.5, so it wears the theme's own colour.
      expect(wcagContrast(paint.fill, paint.ink)).toBeGreaterThan(3);
      expect(paint.text).toBeNull();
    }
    expect(new Set(TILE_COLOURS.map((c) => TILE_TONES[c].hue)).size).toBe(10);
  });
});
