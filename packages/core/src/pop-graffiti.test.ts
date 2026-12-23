import { describe, expect, it } from 'vitest';
import {
  POP_GRAFFITI_LEFT,
  popGraffitiByTop,
  POP_GRAFFITI_RIGHT,
  POP_GRAFFITI_THEMES,
  popGraffitiColors,
  popGraffitiPlacements,
  popGraffitiShape,
  themeHasGraffiti,
} from './pop-graffiti';
import { getPopGraffiti, resetPopGraffitiForTests, setPopGraffiti } from './pop-graffiti-choice';
import { POP_INK } from './pop-theme';

describe('pop graffiti shapes', () => {
  it('keeps the site set: four shapes a side', () => {
    expect(POP_GRAFFITI_LEFT).toHaveLength(4);
    expect(POP_GRAFFITI_RIGHT).toHaveLength(4);
    expect(popGraffitiShape('left', 0)[0]).toEqual({ d: 'M20 150 L90 80 L160 150', stroke: 'page', width: 22 });
  });
  it('pins every shape to the site set (Dec 10 doodles)', () => {
    const sig = (set: typeof POP_GRAFFITI_LEFT) => set.map((sh) => sh.map((p) => ('d' in p ? `${p.d}|${p.stroke}|${p.width}|${p.opacity ?? 1}` : `${p.cx},${p.cy},${p.r}|${p.fill}|${p.stroke ?? '-'}|${p.width ?? 0}`)).join(' ; '));
    expect(sig(POP_GRAFFITI_LEFT)).toEqual([
      'M20 150 L90 80 L160 150|page|22|1 ; M24 158 L94 88 L164 158|ink|3|1 ; 92,196,12|accent|ink|3',
      'M10 120 q30 -36 60 0 t60 0 t60 0|page|9|1 ; M60 200 l22 22 M82 200 l-22 22|ink|5|1',
      'M20 60 l130 -16 M14 82 l150 -18 M30 102 l100 -12|accent|12|0.85 ; 60,190,9|page|-|0 ; 90,214,5|ink|-|0',
      'M30 60 C 90 10, 160 30, 170 100|ink|5|1 ; M152 84 L172 104 L184 78|ink|5|1 ; 50,180,12|accent|ink|3',
    ]);
    expect(sig(POP_GRAFFITI_RIGHT)).toEqual([
      'M40 70 l24 24 M64 70 l-24 24|page|6|1 ; M20 230 L110 140 L200 230|accent|34|0.6 ; M24 236 L114 146 L204 236|ink|3|0.5',
      '120,60,14|accent|ink|3 ; M30 190 l120 -16 M24 210 l140 -18|page|11|0.8',
      'M40 120 L110 50 L180 120|page|20|1 ; M44 128 L114 58 L184 128|ink|3|1 ; M60 210 q20 -24 40 0 t40 0|accent|8|1',
      'M20 90 q30 -36 60 0 t60 0 t60 0|accent|10|0.85 ; M120 190 l22 22 M142 190 l-22 22|ink|5|1 ; 60,200,8|page|-|0',
    ]);
  });
  it('wraps a shape index into the set', () => {
    expect(popGraffitiShape('right', 5)).toBe(POP_GRAFFITI_RIGHT[1]);
    expect(popGraffitiShape('left', -1)).toBe(POP_GRAFFITI_LEFT[3]);
  });
});

describe('popGraffitiColors', () => {
  it('takes the page and accent of the hue, and ink', () => {
    expect(popGraffitiColors('coral')).toEqual({ page: '#FF5A6E', accent: '#C4F030', ink: POP_INK });
    expect(popGraffitiColors('mint')).toEqual({ page: '#22C46A', accent: '#FF4FA3', ink: POP_INK });
  });
});

describe('popGraffitiPlacements', () => {
  it('puts the mock header set on Home at phone width', () => {
    const at = popGraffitiPlacements('home', 412, 600);
    expect(at).toEqual([
      { side: 'right', shape: 2, x: 150, y: -62, size: 150, rot: 4 },
      { side: 'left', shape: 1, x: -46, y: 200, size: 120, rot: -8 },
      { side: 'right', shape: 1, x: 300, y: 92, size: 120, rot: 10 },
    ]);
  });
  it('gives Groceries its own header set', () => {
    expect(popGraffitiPlacements('groceries', 412, 600).slice(0, 1)).toEqual([{ side: 'right', shape: 3, x: 170, y: -70, size: 140, rot: 0 }]);
  });
  it('adds one doodle every 560 px below, sides alternating', () => {
    const below = popGraffitiPlacements('home', 412, 1800).slice(3);
    expect(below.map((p) => [p.side, p.x, p.y, p.shape, p.rot])).toEqual([
      ['left', -80, 620, 2, -6],
      ['right', 342, 1180, 3, 8],
      ['left', -80, 1740, 0, -6],
    ]);
  });
  it('keeps only the edge doodles on a wide page', () => {
    const at = popGraffitiPlacements('home', 1440, 900);
    expect(at.map((p) => [p.side, p.x, p.y])).toEqual([
      ['left', -80, 160],
      ['right', 1370, 720],
    ]);
  });
  it('falls back to the Home set for other pages', () => {
    expect(popGraffitiPlacements('calendar', 412, 100)).toEqual(popGraffitiPlacements('home', 412, 100));
  });
});

describe('graffiti themes and switch', () => {
  it('draws on Pop by day only', () => {
    expect(POP_GRAFFITI_THEMES).toEqual(['pop-day']);
    expect(themeHasGraffiti('pop-day')).toBe(true);
    expect(themeHasGraffiti('pop-night')).toBe(false);
    expect(themeHasGraffiti('graphite')).toBe(false);
    expect(themeHasGraffiti(null)).toBe(false);
  });
  it('is on until switched off', () => {
    resetPopGraffitiForTests();
    expect(getPopGraffiti()).toBe(true);
    setPopGraffiti(false);
    expect(getPopGraffiti()).toBe(false);
    setPopGraffiti(true);
    expect(getPopGraffiti()).toBe(true);
  });
});

describe('popGraffitiByTop', () => {
  it('orders a page\'s doodles top first for the draw-in, keeping every one', () => {
    const spots = popGraffitiPlacements('home', 412, 900);
    const ordered = popGraffitiByTop(spots);
    expect(ordered).toHaveLength(spots.length);
    expect(ordered.map((s) => s.y)).toEqual([...spots.map((s) => s.y)].sort((a, b) => a - b));
  });
});
