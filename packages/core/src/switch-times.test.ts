import { describe, expect, it } from 'vitest';
import { SWITCH_TIMES, SwitchRecorder, formatSwitchMs, keepSwitch, medianMs, switchSummary, type SwitchTime } from './switch-times';

/** Frames every 16 ms from `from` to `to`, telling whether the page has drawn. */
function run(rec: SwitchRecorder, frames: [at: number, drawn: boolean][]): SwitchTime | null {
  for (const [at, drawn] of frames) {
    const done = rec.frame(at, drawn);
    if (done) return done;
  }
  return null;
}
const steady = (from: number, to: number, drawn = true) => {
  const out: [number, boolean][] = [];
  for (let t = from; t <= to; t += 16) out.push([t, drawn]);
  return out;
};

describe('SwitchRecorder', () => {
  it('times a revisit: moved and drawn at the first frame, settled after the last stall', () => {
    const rec = new SwitchRecorder('/tasks', 1000);
    const done = run(rec, [[1040, false], ...steady(1056, 1200), [1320, false], ...steady(1336, 2000)]);
    expect(done).toEqual({ page: '/tasks', first: false, movedMs: 40, drawnMs: 40, settledMs: 320, longestStallMs: 120 });
  });

  it('times a first visit: drawn only once the page says so', () => {
    const rec = new SwitchRecorder('/costs', 0);
    rec.mounting();
    const done = run(rec, [[30, false], ...steady(46, 400, false), [700, true], ...steady(716, 1400)]);
    expect(done?.first).toBe(true);
    expect(done?.movedMs).toBe(30);
    expect(done?.drawnMs).toBe(700);
    expect(done?.settledMs).toBe(700);
    // From the last steady frame (398) to the drawn one (700).
    expect(done?.longestStallMs).toBe(302);
  });

  it('settles no earlier than the page drew, when no frame stalls at all', () => {
    const rec = new SwitchRecorder('/costs', 0);
    rec.mounting();
    const done = run(rec, [...steady(16, 300, false), ...steady(316, 1000)]);
    expect(done?.movedMs).toBe(16);
    expect(done?.drawnMs).toBe(316);
    expect(done?.settledMs).toBe(316);
  });

  it('gives up when the page never settles', () => {
    const rec = new SwitchRecorder('/home', 0);
    const frames: [number, boolean][] = [];
    for (let t = 100; t <= SWITCH_TIMES.giveUpMs + 100; t += 100) frames.push([t, true]);
    const done = run(rec, frames);
    expect(done?.settledMs).toBeNull();
    expect(done?.drawnMs).toBe(100);
  });

  it('reports once', () => {
    const rec = new SwitchRecorder('/home', 0);
    expect(run(rec, steady(16, 1000))).not.toBeNull();
    expect(rec.frame(1100, true)).toBeNull();
  });
});

describe('switch list', () => {
  const s = (first: boolean, drawnMs: number | null, settledMs: number | null): SwitchTime => ({ page: '/x', first, movedMs: 10, drawnMs, settledMs, longestStallMs: 0 });

  it('keeps the newest first, up to the cap', () => {
    let list: SwitchTime[] = [];
    for (let i = 0; i < SWITCH_TIMES.keep + 3; i++) list = keepSwitch(list, s(false, i, i));
    expect(list).toHaveLength(SWITCH_TIMES.keep);
    expect(list[0].drawnMs).toBe(SWITCH_TIMES.keep + 2);
  });

  it('medians skip missing values', () => {
    expect(medianMs([])).toBeNull();
    expect(medianMs([null, 300, 100])).toBe(200);
    expect(medianMs([5, 1, 3])).toBe(3);
  });

  it('sums first visits and revisits apart', () => {
    const sum = switchSummary([s(true, 600, 900), s(true, 800, null), s(false, 40, 200)]);
    expect(sum.first).toEqual({ drawnMs: 700, settledMs: 900, count: 2 });
    expect(sum.again).toEqual({ drawnMs: 40, settledMs: 200, count: 1 });
  });

  it('formats ms and s', () => {
    expect(formatSwitchMs(null)).toBe('–');
    expect(formatSwitchMs(340.4)).toBe('340 ms');
    expect(formatSwitchMs(1240)).toBe('1.2 s');
  });
});
