import { describe, expect, it } from "vitest";
import { linePath } from "./line-path";

const stage = { x: 0, y: 0, w: 1280, h: 800 };
const feature = { x: 60, y: 500, w: 450, h: 60 };
const phoneA = { x: 600, y: 170, w: 270, h: 590 };
const onA = { x: 620, y: 440, w: 230, h: 30 };
const onB = { x: 915, y: 665, w: 230, h: 40 };

/** Every x, y pair the path passes through (its points and control points). */
const points = (d: string) =>
  [...d.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));

const inside = (p: { x: number; y: number }, r: typeof phoneA) => p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h;

describe("linePath", () => {
  it("curves straight into a spot on the first phone", () => {
    expect(linePath(feature, onA, stage, 510, phoneA)).toMatch(/^M514 530 C/);
  });

  it("runs under the first phone to reach a spot on the second", () => {
    const d = linePath(feature, onB, stage, 510, phoneA);
    const pts = points(d);
    // Nothing between the start and the end sits on the first phone.
    expect(pts.slice(1, -1).filter((p) => inside(p, phoneA))).toEqual([]);
    // It passes below the phone, then ends at the spot's left edge.
    expect(Math.max(...pts.map((p) => p.y))).toBeGreaterThan(phoneA.y + phoneA.h);
    expect(pts[pts.length - 1]).toEqual({ x: onB.x - 3, y: onB.y + onB.h / 2 });
  });

  it("draws the plain curve when there is no second phone", () => {
    expect(linePath(feature, onB, stage, 510)).toMatch(/^M514 530 C713 530 713 685 912 685$/);
  });
});
