// A section hue as a flat fill with readable text on it, for small chips and
// dots (the Waiting on sticker, an update's dot; HOUP-837). Pop paints the
// same block colour its leading tiles wear, with ink on it; other themes use
// the hue's tile and glyph. The web twin is CSS: var(--pop-tile, var(--hue-tile))
// under a data-hue attribute.
import { hueSwatch, popTile, type SectionHue } from '@homeup/core';
import { useThemeMaterial } from '../theme/theme-provider';

export function useHueFill(hue: SectionHue): { fill: string; ink: string } {
  const material = useThemeMaterial();
  if (material.pop) {
    return { fill: popTile(hue, material.look).tile, ink: material.look.ink };
  }
  const swatch = hueSwatch(hue, material.sketch ? 'light' : material.scheme);
  return { fill: swatch.tile, ink: swatch.glyph };
}
