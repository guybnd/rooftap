// HOUP-842: core's fold worklets run through the phone's Babel (the worklets
// plugin), which turns each 'worklet' function into a factory that captures
// what it reads where the function is declared. A const or a function the
// worklet reads that is declared further down the file is then undefined on
// the phone, while vitest (no plugin) passes: the sky band header crashed
// that way before it shipped. This compiles the core files with the phone's
// own Babel config and calls their worklets.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const babel = require('@babel/core') as {
  transformSync: (code: string, opts: Record<string, unknown>) => { code?: string | null } | null;
};
const mobile = resolve(__dirname, '../..');
const coreSrc = resolve(mobile, '../../packages/core/src');

/** Loads a core file as the phone builds it; its relative imports are loaded the same way. */
function load(file: string, seen = new Map<string, Record<string, unknown>>()): Record<string, unknown> {
  const path = file.endsWith('.ts') ? file : `${file}.ts`;
  const done = seen.get(path);
  if (done) return done;
  const out = babel.transformSync(readFileSync(path, 'utf8'), {
    filename: path,
    cwd: mobile,
    configFile: join(mobile, 'babel.config.js'),
    babelrc: false,
  });
  const mod = { exports: {} as Record<string, unknown> };
  seen.set(path, mod.exports);
  const req = (id: string) => (id.startsWith('.') ? load(resolve(dirname(path), id), seen) : require(id));
  new Function('exports', 'module', 'require', out?.code ?? '')(mod.exports, mod, req);
  return mod.exports;
}

describe('core fold worklets under the phone Babel', () => {
  const h = load(join(coreSrc, 'pop-header')) as typeof import('@homeup/core');
  const parts = ['num', 'label', 'sky', 'meter', 'chips', 'fade', 'bandSky', 'bandText'] as const;

  it('moves every Pop header part', () => {
    for (const part of parts) {
      const fix = h.popHeaderCorrection(part, { x: 12, y: 60, width: 70, height: 26 }, -16, 378);
      const m = h.popHeaderMove(part, 0.5, fix, 72);
      expect(Number.isFinite(m.x) && Number.isFinite(m.y) && Number.isFinite(m.scale) && Number.isFinite(m.opacity)).toBe(true);
    }
  });

  it('draws the sky band box', () => {
    const r = h.popBandChrome(0.5, { x: 0, y: 40, width: 378, height: 46 }, { x: 12, y: 50, width: 70, height: 26 }, { x: 290, y: -60 });
    expect(Number.isFinite(r.width) && Number.isFinite(r.opacity)).toBe(true);
  });

  it('moves every Graphite header part', () => {
    const place = { x: 12, y: 60, width: 70, height: 26 };
    for (const part of parts) {
      const m = h.graphiteHeaderMove(part, 0.5, place, { statusBottom: -16, hostWidth: 378, num: place, numPx: 72, labelPx: 24 });
      expect(Number.isFinite(m.x) && Number.isFinite(m.y)).toBe(true);
    }
  });
});

describe('page doodle draw-in worklet under the phone Babel', () => {
  const m = load(join(coreSrc, 'pop-motion')) as typeof import('@homeup/core');

  it('uncovers the doodles in turn on the UI thread', () => {
    expect(m.popGraffitiReveal(0, 0)).toBe(0);
    expect(m.popGraffitiReveal(0, 160)).toBeGreaterThan(0.5);
    expect(m.popGraffitiReveal(2, m.popGraffitiInMs(3))).toBe(1);
  });
});

describe('core stack worklets under the phone Babel (stack swipe)', () => {
  const s = load(join(coreSrc, 'now-stack')) as typeof import('@homeup/core');

  it('places cards, sizes the stack and maps a drag along the bar', () => {
    expect(s.nowStackPlace(-1, -0.5, 4)).toBe(3.5);
    expect(s.nowStackSameCard(2, 10, 4)).toBe(true);
    expect(s.nowStackQueueAt(-1, 0, 4)).toBe(3);
    expect(s.nowStackHeight(-0.5, 0, [200, 120, 160], -1e9, 0)).toBe(180);
    expect(s.nowStackScrubQueue(1.5, [1, 2, 5])).toBe(0.5);
  });
});
