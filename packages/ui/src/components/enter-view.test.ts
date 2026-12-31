// A view with an entrance stayed invisible on a phone with animations turned off, so every entrance goes
// through `EnterView`, which leaves it out there (HOUP-1232).
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const motion = { still: false };
vi.mock('react-native-reanimated', () => ({ default: { View: 'AnimatedView' } }));
vi.mock('../theme', () => ({ useStillMotion: () => motion.still }));
const { EnterView } = await import('./enter-view');

const ROOT = path.resolve(__dirname, '../../../..');
/** Has an entrance that draws nothing: an empty view that only tells when it is mounted. */
const NOT_DRAWN = ['packages/ui/src/components/pop-lift.tsx'];

describe('EnterView', () => {
  const fade = { fade: 'in' } as never;
  beforeEach(() => {
    motion.still = false;
  });

  it('comes in with its animation', () => {
    expect(EnterView({ entering: fade }).props).toMatchObject({ entering: fade });
  });

  it('is there at once when motion is off, and keeps the rest', () => {
    motion.still = true;
    expect(EnterView({ entering: fade, className: 'p-2' }).props).toEqual({ entering: undefined, className: 'p-2' });
  });

  it('is how every view in the app comes in', () => {
    const bare: string[] = [];
    for (const dir of ['packages/ui/src', 'apps/mobile/src']) {
      for (const name of readdirSync(path.join(ROOT, dir), { recursive: true, encoding: 'utf8' })) {
        const file = `${dir}/${name}`;
        if (!name.endsWith('.tsx') || name.includes('.test.') || name.endsWith('enter-view.tsx') || NOT_DRAWN.includes(file)) continue;
        const code = readFileSync(path.join(ROOT, file), 'utf8');
        for (const use of code.matchAll(/\bentering=/g)) {
          const tag = [...code.slice(0, use.index).matchAll(/<([A-Z][\w.]*)/g)].at(-1)?.[1];
          if (tag !== 'EnterView') bare.push(`${file}: <${tag}>`);
        }
      }
    }
    expect(bare, 'use EnterView from @homeup/ui').toEqual([]);
  });
});
