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
// HOUP-1029 (speed rule 2): the timer rule covers
// core and the web app too. useAwakeInterval lives in core
// (hooks/use-awake-interval.ts) and holds while the app is in the back (the
// phone's AppState, the web tab's visibility) or its page is off screen, so a
// core hook (a cook clock, a household chat poll) and a web poll hold the same
// way as a phone part. Server routes (apps/web/src/app/api) are not screens
// and are left out.
//
// BASELINE holds the files that were left when useLoop arrived (2026-12-20):
// none; and when the rule reached core and web (2026-12-21): the store sync
// timer (create-group-store.ts, not a React part, it stops with its store),
// the shared clock (one interval for every live time, held off while nobody
// listens) and focus-flash's short search for its row (stops within 2 s). It only shrinks; a stale entry only warns (scripts/guard-baseline.mjs),
// so merge order cannot break main. A short, counted repeat goes through useLoop too
// (its `count` option), so the rule stays one line.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'vitest';
import { checkBaseline } from '../../../../scripts/guard-baseline.mjs';

const repoRoot = path.resolve(__dirname, '../../../..');

const ALLOWED = new Set(['packages/ui/src/primitives/use-loop.ts', 'packages/core/src/hooks/use-awake-interval.ts']);

const BASELINE: Record<string, number> = {
  'apps/web/src/components/focus-flash.tsx': 1,
  'packages/core/src/data/create-group-store.ts': 1,
  'packages/core/src/hooks/use-shared-clock.ts': 1,
};

const BARE_REPEAT = /\bwithRepeat\(/g;
const OTHER_LOOP = /\buseFrameCallback\(|\bAnimated\.loop\(|\bsetInterval\(/g;
// Any use, not only a call (`const tick = setInterval` gets past a call-only match), but not a type (`typeof setInterval`).
const BARE_TIMER = /(?<!typeof\s+)\bsetInterval\b/g;
/** The code without its comments, so a comment that names setInterval does not count. */
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const READS_AWAKE = /\buseLoopsAwake\(/;

function sourceFiles(dirs: string[]): string[] {
  const out = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', ...dirs], { cwd: repoRoot, encoding: 'utf8' });
  return [...new Set(out.split('\n'))].filter(
    (f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f) && !f.includes('/src/test/') && !f.startsWith('apps/web/src/app/api/') && !ALLOWED.has(f),
  );
}

function read(file: string): string | null {
  try {
    return readFileSync(path.join(repoRoot, file), 'utf8');
  } catch {
    return null; // deleted in the working tree
  }
}

describe('endless animations go through useLoop', () => {
  const counts = new Map<string, number>();
  // Phone and UI kit: every loop kind.
  for (const file of sourceFiles(['apps/mobile/src', 'packages/ui/src'])) {
    const text = read(file);
    if (text == null) continue;
    let n = (text.match(BARE_REPEAT) ?? []).length;
    if (!READS_AWAKE.test(text)) n += (text.match(OTHER_LOOP) ?? []).length;
    if (n > 0) counts.set(file, n);
  }
  // Core and web: repeating timers (web animations are CSS, core has none).
  for (const file of sourceFiles(['packages/core/src', 'apps/web/src'])) {
    const text = read(file);
    if (text == null) continue;
    const n = (code(text).match(BARE_TIMER) ?? []).length;
    if (n > 0) counts.set(file, n);
  }

  it('adds no loop that runs while nobody can see it', () => {
    checkBaseline({ name: 'animation-loops BASELINE', counts, baseline: BASELINE, fix: 'Start the loop with useLoop from @homeup/ui, or stop a frame callback / Animated.loop with useLoopsAwake, or use useAwakeInterval (@homeup/core) for a timer' });
  });
});
