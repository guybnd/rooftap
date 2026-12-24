import { describe, expect, it } from 'vitest';
import { POP_GRAFFITI_IN, POP_PRESS, POP_SPRING, POP_TABS, popGraffitiInMs, popGraffitiReveal, popHoldShake, popPeelLip, popSpring, springAt, springCss, springOvershoot, springPhysics, springSettleSeconds } from './pop-motion';

/** A spring stepped by hand (unit mass), to check the closed form against the physics the phone runs. */
function stepped(stiffness: number, damping: number, seconds: number): number {
  let x = 0;
  let v = 0;
  const h = 1 / 20000;
  for (let t = 0; t < seconds; t += h) {
    v += (-stiffness * (x - 1) - damping * v) * h;
    x += v * h;
  }
  return x;
}

describe('Pop spring', () => {
  it('is Punchy: about 6% past its mark, between Snappy and Bouncy', () => {
    expect(POP_SPRING).toEqual({ response: 0.36, damping: 0.66 });
    const snappy = springOvershoot({ response: 0.4, damping: 0.8 });
    const bouncy = springOvershoot({ response: 0.46, damping: 0.55 });
    expect(springOvershoot(POP_SPRING)).toBeGreaterThan(snappy);
    expect(springOvershoot(POP_SPRING)).toBeLessThan(bouncy);
    expect(springOvershoot(POP_SPRING)).toBeCloseTo(0.063, 2);
  });

  it('swings past its mark once and is back within a fifth of a percent', () => {
    let peak = 0;
    let dipAfterPeak = 1;
    for (let t = 0; t <= 2; t += 0.001) {
      const x = springAt(POP_SPRING, t);
      if (x > peak) peak = x;
      else if (peak > 1) dipAfterPeak = Math.min(dipAfterPeak, x);
    }
    expect(peak - 1).toBeCloseTo(springOvershoot(POP_SPRING), 3);
    // The swing back stops well short of 1% under the mark: one swing, not a wobble.
    expect(1 - dipAfterPeak).toBeLessThan(0.006);
  });

  it('matches the mass, stiffness and damping it hands the phone', () => {
    for (const spring of [POP_SPRING, POP_PRESS.down, POP_PRESS.up, POP_PRESS.letGo, POP_PRESS.tap.up]) {
      const { mass, stiffness, damping } = springPhysics(spring);
      expect(mass).toBe(1);
      for (const t of [0.02, 0.05, 0.1, 0.2, 0.4]) {
        expect(springAt(spring, t)).toBeCloseTo(stepped(stiffness, damping, t), 2);
      }
    }
  });

  it('starts at rest and ends on its mark', () => {
    expect(springAt(POP_SPRING, 0)).toBe(0);
    expect(springAt(POP_SPRING, -1)).toBe(0);
    expect(springAt(POP_SPRING, 5)).toBeCloseTo(1, 6);
    expect(springAt({ response: 0.3, damping: 1.4 }, 5)).toBeCloseTo(1, 6);
  });

  it('scales its response and keeps or swaps its damping', () => {
    expect(popSpring(0.5)).toEqual({ response: 0.18, damping: 0.66 });
    expect(popSpring(1, 1)).toEqual({ response: 0.36, damping: 1 });
  });

  it('is at rest in about half a second', () => {
    const seconds = springSettleSeconds(POP_SPRING);
    expect(seconds).toBeGreaterThan(0.4);
    expect(seconds).toBeLessThan(0.6);
    expect(Math.abs(springAt(POP_SPRING, seconds) - 1)).toBeLessThanOrEqual(0.002);
  });

  it('writes itself as a CSS linear() easing with the overshoot in it', () => {
    const { ms, easing } = springCss(POP_SPRING);
    expect(ms).toBe(Math.round(springSettleSeconds(POP_SPRING) * 1000));
    expect(easing.startsWith('linear(0, ')).toBe(true);
    expect(easing.endsWith(', 1)')).toBe(true);
    const stops = easing.slice(7, -1).split(', ').map(Number);
    expect(stops).toHaveLength(25);
    expect(Math.max(...stops)).toBeGreaterThan(1.04);
    expect(stops.every((s) => Number.isFinite(s))).toBe(true);
  });
});

describe('Pop press', () => {
  it('sinks without a bounce and springs back with one', () => {
    expect(springOvershoot(POP_PRESS.down)).toBe(0);
    expect(springOvershoot(POP_PRESS.letGo)).toBe(0);
    expect(springOvershoot(POP_PRESS.up)).toBeGreaterThan(0.1);
    expect(springOvershoot(POP_PRESS.tap.up)).toBeGreaterThan(0.1);
  });

  it('is nearly flat by the time a quick tap lets it go', () => {
    expect(springAt(POP_PRESS.down, POP_PRESS.minMs / 1000)).toBeGreaterThan(0.95);
  });

  it('waits the tap timeout before it sinks, and a pulled sticker lets go faster than it sank', () => {
    expect(POP_PRESS.restMs).toBe(100);
    expect(POP_PRESS.slopPx).toBe(4);
    expect(POP_PRESS.letGo.response).toBeLessThan(POP_PRESS.down.response);
  });
});

describe('popHoldShake', () => {
  it('is still for the quiet start, so a tap never trembles', () => {
    for (const t of [0, 60, 120]) { const s = popHoldShake(t); expect(Math.abs(s.x) + Math.abs(s.y) + Math.abs(s.deg)).toBe(0); }
  });
  it('matches the mock stepped at 1 ms', () => {
    // 30-phone.js holdCharge, with its running angle.
    let ang = 0;
    let last = 0;
    for (let t = 1; t <= 420; t++) {
      const p = Math.min(Math.max((t - 120) / 300, 0), 1);
      // The swing count at the middle of the step: the mock's frames are a coarser sum of the same curve.
      const mid = Math.min(Math.max((t - 0.5 - 120) / 300, 0), 1);
      ang += ((t - last) / 1000) * 2 * Math.PI * (13 + 11 * mid);
      last = t;
      const a = p * (0.25 + 0.75 * p);
      const got = popHoldShake(t);
      expect(got.x).toBeCloseTo(a * 3.1 * Math.sin(ang), 1);
      expect(got.deg).toBeCloseTo(a * 1.15 * Math.sin(ang + 1.2), 1);
    }
  });
});

describe('popPeelLip room (Guy, Dec 10: the strip was cut flat above the row foot)', () => {
  it('can hang past the sticker foot, within the 14 dp room the phone gives it', () => {
    let below = 0;
    for (let f = 1; f <= 260; f += 3) {
      const d = popPeelLip(f, 383, 63.6, 1);
      for (const m of d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)) below = Math.max(below, Number(m[2]) - 63.6);
    }
    // The strip leans out past the foot (the mock's reflection), so its box must not stop at the sticker.
    expect(below).toBeGreaterThan(1);
    // Room 14: the hang, the 3x4 shadow and half the 2.5 stroke fit.
    expect(below + 4 + 1.25).toBeLessThanOrEqual(14);
  });
});

describe('a spring let go while it moves', () => {
  it('starts at the speed it is given and still ends on its mark', () => {
    for (const spring of [{ response: 0.3, damping: 0.6 }, { response: 0.3, damping: 1 }, { response: 0.3, damping: 1.4 }]) {
      expect(springAt(spring, 0.0001, 5) / 0.0001).toBeCloseTo(5, 1);
      expect(springAt(spring, 3, 5)).toBeCloseTo(1, 3);
    }
  });
});

describe('Page doodles draw in (POP_GRAFFITI_IN)', () => {
  it('keeps the picked mock\'s values', () => {
    expect(POP_GRAFFITI_IN).toEqual({ startMs: 0, stepMs: 44, wipeMs: 320, ease: [0.2, 0.7, 0.2, 1], outMs: 150 });
  });

  it('starts at the tap, before the new page\'s stickers land', () => {
    expect(POP_GRAFFITI_IN.startMs).toBeLessThan(POP_TABS.outWaitMs);
    expect(popGraffitiReveal(0, 0)).toBe(0);
    // The first doodle is past halfway uncovered by the time the stickers start landing.
    expect(popGraffitiReveal(0, POP_TABS.outWaitMs)).toBeGreaterThan(0.5);
  });

  it('draws one doodle after another and ends fully drawn', () => {
    expect(popGraffitiReveal(1, 43)).toBe(0);
    expect(popGraffitiReveal(1, 44 + 160)).toBeGreaterThan(popGraffitiReveal(2, 44 + 160));
    expect(popGraffitiReveal(3, popGraffitiInMs(4))).toBe(1);
    expect(popGraffitiInMs(4)).toBe(3 * 44 + 320);
    expect(popGraffitiInMs(0)).toBe(0);
  });

  it('only moves forward', () => {
    let last = 0;
    for (let ms = 0; ms <= 400; ms += 8) {
      const r = popGraffitiReveal(0, ms);
      expect(r).toBeGreaterThanOrEqual(last);
      last = r;
    }
  });
});
