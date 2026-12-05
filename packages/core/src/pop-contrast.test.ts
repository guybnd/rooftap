// Pop contrast guard (Guy, Dec 5: Vapor night text was "really hard to
// read"). Every text and fill pair Pop paints must pass WCAG AA for body
// text (4.5:1), by day and by night, for every section hue. A new colour in
// pop-theme.ts that breaks a pair fails here before it reaches a phone.
import { describe, expect, it } from 'vitest';
import { POP_INK, POP_PAGES, VAPOR, popPage, popTile, popTints } from './pop-theme';
import type { NamedHue } from './section-hues';

function luminance(hex: string): number {
  const n = parseInt(hex.replace('#', ''), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const AA = 4.5;
const HUES = Object.keys(POP_PAGES) as NamedHue[];
const BLOCKS = [VAPOR.pink, VAPOR.lemon, VAPOR.mint, VAPOR.cyan, VAPOR.lavender];

describe('Pop contrast (WCAG AA)', () => {
  it('Vapor: ink and soft ink read on every bright block', () => {
    for (const block of BLOCKS) {
      expect(contrast(VAPOR.ink, block), `ink on ${block}`).toBeGreaterThanOrEqual(AA);
      expect(contrast(VAPOR.inkSoft, block), `soft ink on ${block}`).toBeGreaterThanOrEqual(AA);
    }
  });

  it('Vapor: white and sub text read on the ground and on panels', () => {
    for (const ground of [VAPOR.ground, VAPOR.panel]) {
      expect(contrast(VAPOR.text, ground)).toBeGreaterThanOrEqual(AA);
      expect(contrast(VAPOR.sub, ground)).toBeGreaterThanOrEqual(AA);
    }
  });

  it.each(HUES)('Vapor %s: card, button and picked fills carry ink text', (hue) => {
    const tile = popTile(hue, true);
    const tints = popTints(popPage(hue, true));
    for (const fill of [tile.cardFill, tile.sticker, tints.buttonFill, tints.markHero, VAPOR.pink]) {
      expect(contrast(VAPOR.ink, fill), `${hue} ink on ${fill}`).toBeGreaterThanOrEqual(AA);
    }
    // Section labels: white text on a deep stroke of the page colour.
    expect(contrast(VAPOR.text, tints.markLabel), `${hue} label`).toBeGreaterThanOrEqual(AA);
  });

  it.each(HUES)('Pop day %s: card, button and picked fills carry ink text', (hue) => {
    const tile = popTile(hue, false);
    const tints = popTints(popPage(hue, false));
    for (const fill of [tile.cardFill, tile.sticker, tints.buttonFill, tints.fieldFill, tints.markHero, tints.markLabel, tints.ground]) {
      expect(contrast(POP_INK, fill), `${hue} ink on ${fill}`).toBeGreaterThanOrEqual(AA);
    }
  });
});
