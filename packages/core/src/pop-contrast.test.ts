// Pop contrast guard (Guy, Dec 5: Vapor night text was "really hard to
// read"). Every text and fill pair Pop paints must pass WCAG AA for body
// text (4.5:1), by day and by night, for every section hue. A new colour in
// pop-theme.ts that breaks a pair fails here before it reaches a phone.
import { describe, expect, it } from 'vitest';
import { POP_LOOKS } from './pop-look';
import { POP_STATUS } from './pop-palette';
import { POP_INK, POP_PAGES, POP_SKY, popCalm, popDeepShade, popMutedOn, popPage, popTile, popTints } from './pop-theme';
import type { NamedHue } from './section-hues';
import { THEME_TOKENS } from './theme-colors';
import { oklchToHex } from './widget-colors';

/** The night look's colours under short names. */
const NIGHT = POP_LOOKS.night;
const VAPOR = { ...NIGHT, ...NIGHT.blocks, sub: NIGHT.textSoft };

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

/** `top` at `alpha` over `under`. */
function tint(top: string, under: string, alpha: number): string {
  const at = (hex: string, shift: number) => (parseInt(hex.replace('#', ''), 16) >> shift) & 255;
  return `#${[16, 8, 0].map((s) => Math.round(at(top, s) * alpha + at(under, s) * (1 - alpha)).toString(16).padStart(2, '0')).join('')}`;
}

const AA = 4.5;
/** Rule 5 and audit pick nightlow A: icons, outlines, shadows and meter tracks need 3:1. */
const SHAPE = 3;
const HUES = Object.keys(POP_PAGES) as NamedHue[];
const BLOCKS = [VAPOR.pink, VAPOR.lemon, VAPOR.mint, VAPOR.cyan, VAPOR.lavender];

describe('Pop contrast (WCAG AA)', () => {
  it('Home header: ink reads on every sky fill', () => {
    for (const fill of Object.values(POP_SKY)) {
      expect(contrast(POP_INK, fill), `ink on ${fill}`).toBeGreaterThanOrEqual(AA);
    }
  });

  it('Vapor: ink and soft ink read on every bright block', () => {
    for (const block of BLOCKS) {
      expect(contrast(VAPOR.ink, block), `ink on ${block}`).toBeGreaterThanOrEqual(AA);
      expect(contrast(VAPOR.inkSoft, block), `soft ink on ${block}`).toBeGreaterThanOrEqual(AA);
      // A pill or a meter's chip inside the block keeps the block's ink letters, so its ground stays bright.
      expect(contrast(VAPOR.inkSoft, popMutedOn(block, VAPOR.ink)), `soft ink on a chip in ${block}`).toBeGreaterThanOrEqual(AA);
    }
  });

  it('Vapor: white and sub text read on the ground and on panels', () => {
    for (const ground of [VAPOR.ground, VAPOR.panel]) {
      expect(contrast(VAPOR.text, ground)).toBeGreaterThanOrEqual(AA);
      expect(contrast(VAPOR.sub, ground)).toBeGreaterThanOrEqual(AA);
    }
  });

  it.each(HUES)('Vapor %s: card, button and picked fills carry ink text', (hue) => {
    const tile = popTile(hue, NIGHT);
    const tints = popTints(popPage(hue, NIGHT));
    for (const fill of [tile.cardFill, tile.sticker, tints.buttonFill, tints.markHero, VAPOR.pink]) {
      expect(contrast(VAPOR.ink, fill), `${hue} ink on ${fill}`).toBeGreaterThanOrEqual(AA);
    }
    // Section labels: white text on a deep stroke of the page colour.
    expect(contrast(VAPOR.text, tints.markLabel), `${hue} label`).toBeGreaterThanOrEqual(AA);
  });

  it.each(HUES)('Pop day %s: card, button and picked fills carry ink text', (hue) => {
    const tile = popTile(hue, POP_LOOKS.day);
    const tints = popTints(popPage(hue, POP_LOOKS.day));
    for (const fill of [tile.cardFill, tile.sticker, tints.buttonFill, tints.fieldFill, tints.markHero, tints.markLabel, tints.ground]) {
      expect(contrast(POP_INK, fill), `${hue} ink on ${fill}`).toBeGreaterThanOrEqual(AA);
    }
  });

  it.each(HUES)('Pop day %s: small coral letters read on a panel, on the ground, on their own tint and on the section card', (hue) => {
    const { link, linkOnTile, panel } = POP_LOOKS.day;
    const coral = oklchToHex(THEME_TOKENS['pop-day'].colors.primary);
    // `bg-primary/15` behind "Have" or "Start timer", the strongest tint such words sit on.
    for (const ground of [panel, tint(coral, panel, 0.15), popTints(popPage(hue, POP_LOOKS.day)).ground]) {
      expect(contrast(link!, ground), `${hue} ${link} on ${ground}`).toBeGreaterThanOrEqual(AA);
    }
    const card = popTile(hue, POP_LOOKS.day).cardFill;
    expect(contrast(linkOnTile!, card), `${hue} ${linkOnTile} on ${card}`).toBeGreaterThanOrEqual(AA);
  });

  it.each(HUES)('Vapor %s: calm blocks still carry ink text', (hue) => {
    const tile = popTile(hue, NIGHT);
    expect(contrast(VAPOR.ink, popCalm(tile.cardFill)), `${hue} ink on calm fill`).toBeGreaterThanOrEqual(AA);
  });

  it.each(HUES)('Pop %s: a card shadow stands out from the ground (3:1)', (hue) => {
    for (const night of [false, true]) {
      const tile = popTile(hue, night ? NIGHT : POP_LOOKS.day);
      const ground = night ? VAPOR.ground : popTints(popPage(hue, POP_LOOKS.day)).ground;
      // A shadow needs to separate from either the card or the ground.
      const sep = Math.max(contrast(tile.cardShadow, ground), contrast(tile.cardShadow, tile.cardFill));
      expect(sep, `${hue} ${night ? 'night' : 'day'} shadow ${tile.cardShadow}`).toBeGreaterThanOrEqual(SHAPE);
    }
  });

  it('Pop: deep shade of any block is darker than the block (3:1)', () => {
    for (const fill of [...BLOCKS, ...HUES.map((h) => popTile(h, POP_LOOKS.day).cardFill)]) {
      expect(contrast(popDeepShade(fill), fill), `shade of ${fill}`).toBeGreaterThanOrEqual(SHAPE);
    }
  });

  it('Pop: status meter fills show on day and night tracks (3:1 against the ink edge)', () => {
    for (const fill of Object.values(POP_STATUS)) {
      expect(contrast(POP_INK, fill), `day ${fill}`).toBeGreaterThanOrEqual(SHAPE);
      expect(contrast(VAPOR.panel, fill), `night track ${fill}`).toBeGreaterThanOrEqual(SHAPE);
    }
  });

  it('Vapor: cyan outlines and sub text read at night (3:1)', () => {
    expect(contrast(VAPOR.cyan, VAPOR.ground)).toBeGreaterThanOrEqual(SHAPE);
    expect(contrast(VAPOR.sub, VAPOR.panel)).toBeGreaterThanOrEqual(SHAPE);
  });
});
