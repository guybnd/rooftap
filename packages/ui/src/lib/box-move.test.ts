// boxMove moves a view about its centre (React Native's default origin) from
// the box it is laid out in to a target box: the weather band's nine-piece box
// is built from it (HOUP-1000).
import { describe, expect, it } from 'vitest';
import { boxMove } from './box-move';

/** Where a point of the laid-out box lands after the move. */
function land(m: ReturnType<typeof boxMove>, x: number, y: number, w: number, h: number, px: number, py: number) {
  const [tx, ty, sx, sy] = m.transform.map((t) => Object.values(t)[0] as number);
  const cx = x + w / 2;
  const cy = y + h / 2;
  return [cx + tx + sx * (px - cx), cy + ty + sy * (py - cy)];
}

describe('boxMove', () => {
  it('puts the corners of the laid-out box on the corners of the target', () => {
    const m = boxMove(16, 0, 300, 45, 220, 4, 80, 30);
    expect(land(m, 16, 0, 300, 45, 16, 0)).toEqual([220, 4]);
    expect(land(m, 16, 0, 300, 45, 316, 45)).toEqual([300, 34]);
  });

  it('stays put when the target is the box itself', () => {
    expect(boxMove(0, 16, 320, 13, 0, 16, 320, 13).transform).toEqual([{ translateX: 0 }, { translateY: 0 }, { scaleX: 1 }, { scaleY: 1 }]);
  });
});
