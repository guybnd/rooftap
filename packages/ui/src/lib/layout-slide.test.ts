// Reanimated 4.5 does not draw the frame that a layout transition ends on, so every one goes through
// `layoutSlide`, which stands at the end for a frame before it says so (HOUP-1130).
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

type Move = { current: number; onStart: (self: Move) => void; onFrame: (self: Move, now: number) => boolean };
/** A timed move as Reanimated makes one: its last frame sets the end and says so in one step. */
const timed = (from: number, to: number, ms: number, less = false): Move => ({
  current: from,
  onStart: (self) => {
    if (!less) return;
    self.current = to;
    self.onFrame = () => true;
  },
  onFrame: (self, now) => {
    self.current = from + (to - from) * Math.min(1, now / ms);
    return now >= ms;
  },
});
const built = { originY: timed(64, 0, 280) };
vi.mock('react-native-reanimated', () => {
  const builder = { duration: () => builder, easing: () => builder, build: () => () => ({ initialValues: {}, animations: built }) };
  return { LinearTransition: builder };
});
const { landBeforeTheEnd, layoutSlide } = await import('./layout-slide');

/** What the screen shows at the end: a frame that also says "over" is not drawn. */
function drawn(move: Move, frames: number[]): number {
  let shown = move.current;
  move.onStart(move);
  for (const now of frames) {
    if (move.onFrame(move, now)) break;
    shown = move.current;
  }
  return shown;
}

describe('layoutSlide', () => {
  it('draws a slide to its end on a phone that stalls', () => {
    const frames = [16, 32, 100, 400, 416, 432];
    // What Reanimated does by itself: the row stays where the stall found it.
    expect(drawn(timed(64, 0, 280), frames)).toBeGreaterThan(40);
    built.originY = timed(64, 0, 280);
    layoutSlide(280)({} as never);
    expect(drawn(built.originY, frames)).toBe(0);
    expect(built.originY.onFrame(built.originY, 448)).toBe(true);
  });

  it('puts a row in its place at once with less motion', () => {
    expect(drawn(timed(64, 0, 280, true), [0, 16])).toBe(64);
    built.originY = timed(64, 0, 280, true);
    layoutSlide(280)({} as never);
    expect(drawn(built.originY, [0, 16])).toBe(0);
  });

  it('lands each part of a slide by itself on the phone', () => {
    // Hermes keeps one variable for all rounds of a loop, as `var` does here.
    const onPhone = new Function(`return ${landBeforeTheEnd.toString().replace(/\b(let|const)\b/g, 'var')}`)() as typeof landBeforeTheEnd;
    const parts = { height: timed(152, 152, 280), originY: timed(175, 327, 280) };
    onPhone(parts as never);
    for (const part of Object.values(parts)) part.onStart(part);
    for (const now of [264, 281]) for (const part of Object.values(parts)) part.onFrame(part, now);
    expect(parts.originY.current).toBe(327);
  });

  it('counts a slide for as long as it runs', () => {
    const running = { value: 0 };
    built.originY = timed(64, 0, 280);
    const { callback } = layoutSlide(280, undefined, running as never)({} as never);
    expect(running.value).toBe(1);
    callback?.(true);
    expect(running.value).toBe(0);
  });

  it('is the only layout transition in the app', () => {
    const root = path.resolve(__dirname, '../../../..');
    const seen: string[] = [];
    for (const dir of ['packages/ui/src', 'apps/mobile/src']) {
      for (const name of readdirSync(path.join(root, dir), { recursive: true, encoding: 'utf8' })) {
        if (!/\.tsx?$/.test(name) || /\.test\.tsx?$/.test(name) || name.split(path.sep).join('/') === 'lib/layout-slide.ts') continue;
        if (/\b(LinearTransition|SequencedTransition|FadingTransition|JumpingTransition|CurvedTransition|EntryExitTransition)\b/.test(readFileSync(path.join(root, dir, name), 'utf8'))) seen.push(`${dir}/${name}`);
      }
    }
    expect(seen).toEqual([]);
  });
});
