import { describe, expect, it } from 'vitest';
import {
  addBootRecord,
  bootSteps,
  bootTotalMs,
  cleanBootHistory,
  BOOT_HISTORY_SIZE,
  createBootRecorder,
  formatBootMs,
  medianBootTotalMs,
  SETTLE_GIVE_UP_MS,
  watchSettle,
  type BootMarks,
} from './boot-timeline';

const full: BootMarks = {
  appStart: 0,
  codeStart: 300,
  codeLoaded: 1100,
  fontsReady: 1250,
  routeDecided: 1400,
  homeCode: 1500,
  homeBuild: 1700,
  homeDrawn: 2000,
  homeFilled: 2100,
  settled: 3500,
};

describe('bootSteps', () => {
  it('measures each step from the mark before it', () => {
    expect(bootSteps(full).map((s) => [s.id, s.ms])).toEqual([
      ['codeStart', 300],
      ['codeLoaded', 800],
      ['fontsReady', 150],
      ['routeDecided', 150],
      ['homeCode', 100],
      ['homeBuild', 200],
      ['homeDrawn', 300],
      ['homeFilled', 100],
      ['settled', 1500],
    ]);
  });

  it('measures Settle from Home drawn, even when the lists fill after it', () => {
    expect(bootSteps({ ...full, homeFilled: 4000 }).find((s) => s.id === 'settled')?.ms).toBe(1500);
  });

  it('starts a step at the closest recorded mark when one is missing', () => {
    const { appStart: _a, codeStart: _c, ...rest } = full;
    const steps = bootSteps(rest);
    expect(steps[0].ms).toBeNull();
    expect(steps[1].ms).toBeNull();
    expect(steps[2].ms).toBe(150);
    const noFonts = { ...full, fontsReady: undefined };
    expect(bootSteps(noFonts).find((s) => s.id === 'routeDecided')?.ms).toBe(300);
  });

  it("shows 0 for Home's code loaded early, and starts the next step at the latest mark", () => {
    const steps = bootSteps({ ...full, homeCode: 1200 });
    expect(steps.find((s) => s.id === 'homeCode')?.ms).toBe(0);
    expect(steps.find((s) => s.id === 'homeBuild')?.ms).toBe(300);
  });

  it('gives no length to a step that runs backwards', () => {
    expect(bootSteps({ ...full, homeFilled: 1900 }).find((s) => s.id === 'homeFilled')?.ms).toBeNull();
  });
});

describe('bootTotalMs', () => {
  it('runs from the first recorded mark to Home drawn', () => {
    expect(bootTotalMs(full)).toBe(2000);
    expect(bootTotalMs({ ...full, appStart: undefined })).toBe(1700);
    expect(bootTotalMs(full, 'settled')).toBe(3500);
  });
  it('is null without the end mark', () => {
    expect(bootTotalMs({ appStart: 0 })).toBeNull();
  });
});

describe('formatBootMs', () => {
  it('shows ms under a second and tenths of seconds above', () => {
    expect(formatBootMs(320)).toBe('320 ms');
    expect(formatBootMs(1440)).toBe('1.4 s');
    expect(formatBootMs(null)).toBe('–');
  });
});

describe('history', () => {
  it('keeps the newest starts first, up to the limit, and drops bad entries', () => {
    let h = addBootRecord(null, { at: '1', marks: full });
    for (let i = 2; i <= BOOT_HISTORY_SIZE + 2; i++) h = addBootRecord(h, { at: String(i), marks: full });
    expect(h).toHaveLength(BOOT_HISTORY_SIZE);
    expect(h[0].at).toBe(String(BOOT_HISTORY_SIZE + 2));
    expect(addBootRecord([{ nope: 1 } as never], { at: 'x', marks: full })).toHaveLength(1);
  });

  it('drops kept entries that do not read as starts', () => {
    expect(cleanBootHistory('nope')).toEqual([]);
    expect(cleanBootHistory([{ at: 'x', marks: full }, { at: 'y' }, null])).toEqual([{ at: 'x', marks: full }]);
  });

  it('takes the median total', () => {
    const rec = (homeDrawn: number) => ({ at: 'x', marks: { codeStart: 0, homeDrawn } });
    expect(medianBootTotalMs([rec(1000), rec(5000), rec(2000)])).toBe(2000);
    expect(medianBootTotalMs([rec(1000), rec(2000)])).toBe(1500);
    expect(medianBootTotalMs([])).toBeNull();
  });
});

describe('createBootRecorder', () => {
  it('reports nothing for a discarded start', () => {
    const reports: BootMarks[] = [];
    const r = createBootRecorder(() => 0, (m) => reports.push(m));
    r.mark('codeStart');
    r.discard();
    r.mark('settled');
    r.finish();
    expect(reports).toEqual([]);
  });

  it('keeps the first time of each mark and reports once on settle', () => {
    let t = 0;
    const reports: BootMarks[] = [];
    const r = createBootRecorder(() => t, (m) => reports.push(m));
    r.mark('codeStart');
    t = 10;
    r.mark('codeStart');
    r.mark('homeDrawn', 50);
    r.mark('settled', 90);
    r.mark('homeFilled', 95);
    r.finish();
    expect(reports).toEqual([{ codeStart: 0, homeDrawn: 50, settled: 90 }]);
    expect(r.done).toBe(true);
  });
});

describe('watchSettle', () => {
  function run(gaps: number[]) {
    let t = 0;
    const frames: (() => void)[] = [];
    let result: number | null | undefined;
    watchSettle(
      () => t,
      (cb) => frames.push(cb),
      (at) => (result = at),
      0
    );
    for (const gap of gaps) {
      const cb = frames.shift();
      if (!cb) break;
      t += gap;
      cb();
    }
    return result;
  }

  it('settles at the end of the last late frame once 500 ms pass quietly', () => {
    const gaps = [16, 16, 400, 16, ...Array(40).fill(16)];
    // The late frame ends at 432 (16 + 16 + 400); quiet from there for 500 ms.
    expect(run(gaps)).toBe(432);
  });

  it('gives up with null when the thread never goes quiet', () => {
    expect(run(Array(Math.ceil(SETTLE_GIVE_UP_MS / 100) + 2).fill(100))).toBeNull();
  });
});
