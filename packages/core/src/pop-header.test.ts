import { POP_SKY_BAND } from './pop-theme';
import { POP_SKY_CHART } from './pop-sky-chart';
import { describe, expect, it } from 'vitest';
import { GRAPHITE_HEADER, POP_HEADER, POP_HEADER_BAND, POP_HEADER_ROW_MID, popBandChrome, popHeaderBandMove,
  popBandSkySwap, graphiteHeaderBarBottom, graphiteHeaderLabelWiden, graphiteHeaderMove, popHeaderCorrection, popHeaderLabelBeside, popHeaderLabelWiden, popHeaderNumRest, POP_STRIP_NUM_PX, popHeaderLineOpacity, popHeaderGroundFill, popHeaderMockMove, popHeaderMove, popHeaderProgress, popHeaderFadeOut } from './pop-header';


describe('pop header shrink', () => {
  it('folds over the scroll it is given and stops at both ends', () => {
    expect(popHeaderProgress(-30, 206)).toBe(0);
    expect(popHeaderProgress(103, 206)).toBe(0.5);
    expect(popHeaderProgress(400, 206)).toBe(1);
    expect(popHeaderProgress(50, 0)).toBe(0);
  });

  it('ends each part where the mock does', () => {
    expect(popHeaderMockMove('num', 1)).toMatchObject({ x: 2, y: -56, scale: 0.4 });
    expect(popHeaderMockMove('label', 1)).toMatchObject({ x: 46, y: -142, scale: 0.62 });
    expect(popHeaderMockMove('label', 0.25)).toMatchObject({ x: 64, y: -26 });
    expect(popHeaderMockMove('sky', 1)).toMatchObject({ x: 69, y: -93, scale: 0.6 });
    expect(popHeaderMockMove('meter', 1).y).toBe(-164);
    expect(popHeaderMockMove('chips', 0.3).opacity).toBe(0);
    expect(popHeaderMockMove('fade', 0).opacity).toBe(1);
    expect(popHeaderLineOpacity(0.7)).toBe(0);
    expect(popHeaderLineOpacity(1)).toBe(1);
  });

  it('adds nothing to the mock when the app is laid out like the mock', () => {
    for (const part of ['num', 'label', 'meter'] as const) {
      const m = POP_HEADER[part];
      const fix = popHeaderCorrection(part, { x: m.x, y: m.y, width: 50 }, 36);
      expect(fix.x).toBeCloseTo(0, 5);
      expect(fix.y).toBeCloseTo(0, 5);
    }
    const sky = popHeaderCorrection('sky', { x: 220, y: 131, width: 172 }, 36);
    expect(Math.abs(sky.x)).toBeLessThan(0.5);
    expect(sky.y).toBeCloseTo(0, 5);
  });

  it('lands a part placed elsewhere at the mock end, measured from the status bar', () => {
    const place = { x: 4, y: 40, width: 56 };
    const end = popHeaderMove('num', 1, popHeaderCorrection('num', place, -16));
    // mock end: 4 px under the status bar, 2 px in from where it started
    expect(place.y + end.y).toBeCloseTo(-16 + 4, 5);
    expect(place.x + end.x).toBeCloseTo(4 + 2, 5);
    const sky = { x: 200, y: 30, width: 150 };
    const skyEnd = popHeaderMove('sky', 1, popHeaderCorrection('sky', sky, -16));
    // the weather keeps its right edge as it shrinks to 0.6
    expect(sky.x + skyEnd.x + 0.6 * sky.width).toBeCloseTo(sky.x + sky.width, 5);
    expect(sky.y + skyEnd.y).toBeCloseTo(-16 + 2, 5);
  });

  it('keeps the mock gap between a two-digit count and the label', () => {
    expect(popHeaderLabelWiden(56)).toBe(0);
    expect(popHeaderLabelWiden(40)).toBe(0);
    expect(popHeaderLabelWiden(106)).toBeCloseTo(20, 5);
  });
});

describe('Pop strip beside the weather pill (HOUP-824)', () => {
  const rest = POP_STRIP_NUM_PX / POP_HEADER.num.px;

  it('keeps the mock count as it was', () => {
    expect(popHeaderNumRest(undefined)).toBe(1);
    expect(popHeaderNumRest(POP_HEADER.num.px)).toBe(1);
    expect(popHeaderMove('num', 1, { x: 0, y: 0 }).scale).toBeCloseTo(POP_HEADER.num.scale);
  });

  it('lands a smaller count at the mock folded size', () => {
    const end = popHeaderMove('num', 1, { x: 0, y: 0 }, POP_STRIP_NUM_PX);
    expect(end.scale * rest).toBeCloseTo(POP_HEADER.num.scale);
    expect(popHeaderMove('num', 0, { x: 0, y: 0 }, POP_STRIP_NUM_PX).scale).toBe(1);
  });

  it('measures the label gap from a smaller count at the mock size', () => {
    // A two-digit count 80 px wide at 64 px is 110 px at the mock 88 px.
    expect(popHeaderLabelWiden(80, POP_STRIP_NUM_PX)).toBeCloseTo(popHeaderLabelWiden(110));
    expect(popHeaderLabelWiden(40, POP_STRIP_NUM_PX)).toBe(0);
  });

  it('brings a label beside the count back to where one under it starts', () => {
    expect(popHeaderLabelBeside(20, 70)).toBe(-50);
    expect(popHeaderLabelBeside(20, 20)).toBe(0);
  });
});

describe('Graphite fold (HOUP-760)', () => {
  const ctx = { statusBottom: -16, hostWidth: 380, num: { x: 0, y: 60, width: 70, height: 103 }, numPx: 112, labelPx: 22 };
  const S = ctx.statusBottom;
  const end = (part: Parameters<typeof graphiteHeaderMove>[0], place: { x: number; y: number; width: number; height: number }) => {
    const m = graphiteHeaderMove(part, 1, place, ctx);
    return { x: place.x + m.x, y: place.y + m.y, scale: m.scale, opacity: m.opacity };
  };

  it('holds every part still at the start', () => {
    for (const part of ['num', 'label', 'sky', 'meter', 'fade'] as const) {
      const m = graphiteHeaderMove(part, 0, { x: 5, y: 40, width: 50, height: 20 }, ctx);
      expect([m.x + 0, m.y + 0, m.scale, m.opacity]).toEqual([0, 0, 1, 1]);
    }
  });

  it('ends the count at 44 px, centred on the 52 px row 10 px under the status bar', () => {
    const e = end('num', ctx.num);
    expect(e.scale).toBeCloseTo(44 / 112);
    expect(e.y + (103 * e.scale) / 2).toBeCloseTo(S + 10 + 26);
    expect(e.x).toBe(0);
  });

  it('puts the label at 14 px, 8 px after the folded count, its foot on the count foot', () => {
    const e = end('label', { x: 84, y: 120, width: 120, height: 24 });
    expect(e.scale).toBeCloseTo(14 / 22);
    const sn = 44 / 112;
    expect(e.x).toBeCloseTo(70 * sn + 8);
    const numFoot = S + 36 + (103 * sn) / 2;
    expect(e.y + 24 * e.scale).toBeCloseTo(numFoot - GRAPHITE_HEADER.label.lift);
  });

  it('moves the weather flush right on the row and the segments 12 px under it', () => {
    const sky = end('sky', { x: 150, y: 0, width: 160, height: 38 });
    expect(sky.x + 160).toBe(380);
    const inset = graphiteHeaderMove('sky', 1, { x: 150, y: 0, width: 160, height: 38 }, { ...ctx, num: { ...ctx.num, x: 4 } });
    expect(150 + inset.x + 160).toBe(376);
    expect(sky.y + 19).toBe(S + 36);
    expect(end('meter', { x: 0, y: 180, width: 380, height: 6 }).y).toBe(S + 74);
    expect(graphiteHeaderBarBottom(S)).toBe(S + 92);
  });

  it('fades date, gear, caption and chips over the first 30% of the scroll', () => {
    expect(graphiteHeaderMove('fade', 0.3, { x: 0, y: 0, width: 1, height: 1 }, ctx).opacity).toBe(0);
    expect(graphiteHeaderMove('chips', 0.15, { x: 0, y: 0, width: 1, height: 1 }, ctx).opacity).toBeCloseTo(0.5);
  });

  it('gives the chart only the room a count wider than the mock one digit leaves', () => {
    expect(graphiteHeaderLabelWiden(60, 112)).toBe(0);
    expect(graphiteHeaderLabelWiden(130, 112)).toBeCloseTo((130 * 44) / 112 - 25);
  });
});

describe('sky band fold (pick B, fold F1)', () => {
  it('sends the weather flush right onto the bar row at the sky end scale', () => {
    const place = { x: 12, y: 60, width: 70, height: 26 };
    const fix = popHeaderCorrection('bandSky', place, -16, 378);
    const end = popHeaderMove('bandSky', 1, fix);
    // Right edge on the header's right edge, middle on the folded row.
    expect(place.x + end.x + place.width * end.scale).toBeCloseTo(378, 5);
    expect(place.y + end.y + (place.height * end.scale) / 2).toBeCloseTo(-16 + POP_HEADER_ROW_MID, 5);
    expect(end.scale).toBeCloseTo(POP_HEADER_BAND.skyScale, 5);
    // The weather's temperature lands at the bare temperature's size.
    expect(POP_SKY_BAND.tempPx * POP_HEADER_BAND.skyScale).toBeCloseTo(POP_SKY_CHART.tempPx, 5);
    expect(popHeaderMove('bandSky', 0, fix)).toMatchObject({ x: 0, y: 0, scale: 1 });
  });

  it('fades the condition and tips over the first quarter', () => {
    expect(popHeaderMockMove('bandText', 0).opacity).toBe(1);
    expect(popHeaderMockMove('bandText', 0.25).opacity).toBe(0);
    expect(popHeaderCorrection('bandText', { x: 5, y: 5, width: 5 }, 0)).toEqual({ x: 0, y: 0 });
  });

  it('closes the band to a pill around the weather and fades it over 0.35 to 0.85', () => {
    const rest = { x: 0, y: 40, width: 378, height: 46 };
    const sky = { x: 12, y: 50, width: 70, height: 26 };
    const fix = popHeaderCorrection('bandSky', sky, -16, 378);
    expect(popBandChrome(0, rest, sky, fix)).toEqual({ ...rest, opacity: 1 });
    const end = popBandChrome(1, rest, sky, fix);
    const s = POP_HEADER_BAND.skyScale;
    expect(end.x).toBeCloseTo(sky.x + fix.x - POP_HEADER_BAND.wrap.x, 5);
    expect(end.width).toBeCloseTo(sky.width * s + 2 * POP_HEADER_BAND.wrap.x, 5);
    expect(end.height).toBeCloseTo(sky.height * s + 2 * POP_HEADER_BAND.wrap.y, 5);
    expect(end.opacity).toBe(0);
    expect(popBandChrome(0.35, rest, sky, fix).opacity).toBe(1);
  });
});

describe('sky band header moves (F1: straight lines)', () => {
  it('sends the label straight to the mock end', () => {
    const fix = { x: -30, y: 12 };
    const end = popHeaderMove('label', 1, fix);
    const half = popHeaderBandMove('label', 0.5, fix);
    expect(half.x).toBeCloseTo(end.x / 2, 5);
    expect(half.y).toBeCloseTo(end.y / 2, 5);
    expect(popHeaderBandMove('label', 1, fix)).toMatchObject({ x: end.x, y: end.y, scale: end.scale });
  });

  it('carries the condition and tips along with the weather while they fade', () => {
    const m = popHeaderBandMove('bandText', 0.1, { x: 0, y: 0 }, undefined, { x: 300, y: -60 });
    expect(m.x).toBeCloseTo(30, 5);
    expect(m.y).toBeCloseTo(-6, 5);
    expect(m.opacity).toBeGreaterThan(0);
    expect(m.opacity).toBeLessThan(1);
  });

  it('leaves the other parts on the round 2 path', () => {
    expect(popHeaderBandMove('num', 0.4, { x: 3, y: 4 }, 72)).toEqual(popHeaderMove('num', 0.4, { x: 3, y: 4 }, 72));
  });
});

describe('popBandSkySwap (HOUP-842)', () => {
  it('keeps the band face until the band is nearly gone, then hands over to the bare one', () => {
    expect(popBandSkySwap(0)).toBe(0);
    expect(popBandSkySwap(POP_HEADER_BAND.swap.from)).toBe(0);
    expect(popBandSkySwap(POP_HEADER_BAND.swap.to)).toBe(1);
    expect(POP_HEADER_BAND.swap.to).toBeLessThanOrEqual(POP_HEADER_BAND.out.to);
  });
});

describe('popHeaderGroundFill', () => {
  it('is clear at rest and full from a quarter of the fold', () => {
    expect(popHeaderGroundFill(0)).toBe(0);
    expect(popHeaderGroundFill(0.125)).toBe(0.5);
    expect(popHeaderGroundFill(0.25)).toBe(1);
    expect(popHeaderGroundFill(1)).toBe(1);
    expect(popHeaderGroundFill(-1)).toBe(0);
  });
});

describe('popHeaderFadeOut (HOUP-931)', () => {
  it('shows a leaving part whole at rest and none from the end of the fade', () => {
    expect(popHeaderFadeOut(0)).toBe(1);
    expect(popHeaderFadeOut(POP_HEADER.fade.to)).toBe(0);
    expect(popHeaderFadeOut(1)).toBe(0);
    expect(popHeaderFadeOut(POP_HEADER.fade.to / 2)).toBeCloseTo(0.5);
  });

  it('is the fade parts own opacity', () => {
    for (const p of [0, 0.1, 0.2, 0.3, 0.6]) expect(popHeaderMockMove('fade', p).opacity).toBe(popHeaderFadeOut(p));
  });
});
