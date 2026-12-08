import { describe, expect, it } from 'vitest';
import { POP_GROW, popGrowDrag, popGrowFrame, popGrowFromRadius, popGrowGhost, popGrowRelease, popGrowSpan, popGrowTile, type PopGrowShape } from './pop-grow';

const row: PopGrowShape = {
  from: { x: 20, y: 500, width: 372, height: 64 },
  fromRadius: popGrowFromRadius(false, 372, 16),
  to: { x: 0, y: 300, width: 412, height: 480 },
  toRadiusTop: 28,
  toRadiusBottom: 0,
  border: 3,
  fab: false,
};

describe('pop grow (round 2 open and roof)', () => {
  it('starts on the source and ends on the sheet', () => {
    const a = popGrowFrame(row, 0);
    expect(a).toMatchObject({ x: 20, y: 500, width: 372, height: 64, radiusTop: 16, radiusBottom: 16, sourceColour: 1, cloneOpacity: 1, insideOpacity: 0, scrim: 0, stageScale: 1 });
    const b = popGrowFrame(row, 1);
    expect(b).toMatchObject({ x: 0, y: 300, width: 412, height: 480, radiusTop: 28, radiusBottom: 0, sourceColour: 0, cloneOpacity: 0, insideOpacity: 1, insideScale: 1, scrim: 1, stageScale: 0.96 });
  });

  it('blends the colour by 45%, shows the insides from 10% to 52% and drops the copy by 36%', () => {
    expect(popGrowFrame(row, 0.45).sourceColour).toBe(0);
    expect(popGrowFrame(row, 0.1).insideOpacity).toBe(0);
    expect(popGrowFrame(row, 0.52).insideOpacity).toBe(1);
    expect(popGrowFrame(row, 0.36).cloneOpacity).toBe(0);
  });

  it('grows from the + as a circle that fades in, with the tiles in turn', () => {
    const fab: PopGrowShape = { ...row, from: { x: 178, y: 720, width: 56, height: 56 }, fromRadius: popGrowFromRadius(true, 56, 0), fab: true };
    expect(fab.fromRadius).toBe(28);
    expect(popGrowFrame(fab, 0).boxOpacity).toBe(0);
    expect(popGrowFrame(fab, 0.1).boxOpacity).toBe(1);
    expect(popGrowFrame(fab, 0.22).insideOpacity).toBe(0);
    expect(popGrowTile(0, 0.4)).toEqual({ opacity: 0, scale: POP_GROW.tiles.scale });
    expect(popGrowTile(2, 0.9)).toEqual({ opacity: 1, scale: 1 });
    expect(popGrowTile(3, 0.6).opacity).toBeLessThan(popGrowTile(0, 0.6).opacity);
    expect(popGrowGhost({ x: 178, y: 720, width: 56, height: 56 }, { x: 20, y: 320, width: 28, height: 28 }, 1)).toEqual({ x: -158, y: -400, scale: 0.5 });
  });

  it('follows a drag and decides on the let-go as the mock does', () => {
    const span = popGrowSpan(row.from, row.to);
    expect(span).toBe(280);
    expect(popGrowDrag(1, 140, span)).toBe(0.5);
    expect(popGrowDrag(1, -100, span)).toBe(1.05);
    expect(popGrowRelease(0.7, 0, span).close).toBe(false);
    expect(popGrowRelease(0.6, 0, span).close).toBe(true);
    expect(popGrowRelease(0.9, 800, span).close).toBe(true);
    expect(popGrowRelease(0.9, -5000, span).v0).toBe(9);
  });
});
