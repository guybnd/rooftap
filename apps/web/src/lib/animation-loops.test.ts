// Endless animations start through useLoop (packages/ui/src/primitives/use-loop.ts).
// A loop wakes the UI thread every frame for as long as it runs. Tab pages stay
// mounted when you leave them (freezeOnBlur is off) and the app keeps its views
// in the background, so a bare `withRepeat(..., -1)` on a breathing card edge,
// a pulsing meter or a skeleton kept spending frames nobody could see
// (HOUP-980). useLoop runs the same animation and holds it while the app is in
// the background or its page is out of sight (useLoopsAwake). This test fails
// on a new withRepeat outside useLoop, and on a frame callback or Animated.loop
// in a file that does not read useLoopsAwake. A bare setInterval counts too: a
// repeating timer goes through useAwakeInterval, which holds the same way
// (Pop batch 4: Home's header drift check woke both threads twice a second on
// a hidden tab).
//
// BASELINE holds the files that were left when useLoop arrived (2026-12-20):
// none. It only shrinks; a stale entry only warns (scripts/guard-baseline.mjs),
// so merge order cannot break main. A short, counted repeat goes through useLoop too
// (its `count` option), so the rule stays one line.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'vitest';
import { checkBaseline } from '../../../../scripts/guard-baseline.mjs';

const repoRoot = path.resolve(__dirname, '../../../..');

const ALLOWED = new Set(['packages/ui/src/primitives/use-loop.ts']);

const BASELINE: Record<string, number> = {};

const BARE_REPEAT = /\bwithRepeat\(/g;
const OTHER_LOOP = /\buseFrameCallback\(|\bAnimated\.loop\(|\bsetInterval\(/g;
const READS_AWAKE = /\buseLoopsAwake\(/;

function sourceFiles(): string[] {
  const out = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'apps/mobile/src', 'packages/ui/src'], { cwd: repoRoot, encoding: 'utf8' });
  return [...new Set(out.split('\n'))].filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f) && !f.includes('/src/test/') && !ALLOWED.has(f));
}

describe('endless animations go through useLoop', () => {
  const counts = new Map<string, number>();
  for (const file of sourceFiles()) {
    let text: string;
    try {
      text = readFileSync(path.join(repoRoot, file), 'utf8');
    } catch {
      continue; // deleted in the working tree
    }
    let n = (text.match(BARE_REPEAT) ?? []).length;
    if (!READS_AWAKE.test(text)) n += (text.match(OTHER_LOOP) ?? []).length;
    if (n > 0) counts.set(file, n);
  }

  it('adds no loop that runs while nobody can see it', () => {
    checkBaseline({ name: 'animation-loops BASELINE', counts, baseline: BASELINE, fix: 'Start the loop with useLoop from @homeup/ui, or stop a frame callback / Animated.loop with useLoopsAwake, or use useAwakeInterval for a timer' });
  });
});
