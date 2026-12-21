// A clock kept in a screen redraws the whole screen on every tick: a cook
// timer at the top of cook mode redrew every step, pill and button each
// second. A live time belongs in the small leaf that shows it, reading a
// shared ticker (core hooks/use-shared-clock.ts: useSharedClock, and
// useSharedCookClock for cook timers), the way LiveCookCard,
// LiveStepTimerChip and CookStepTimers do on both apps.
//
// This test counts clocks in route files (apps/mobile/src/app/**,
// apps/web/src/app/**): `setInterval(` and the clock hooks. Leaf components
// outside app/ are fine. Server routes (apps/web/src/app/api/**) are left out:
// they draw nothing. BASELINE holds the clocks left in route files. It only
// shrinks: move the clock into a leaf and lower or delete the file's count.
// A stale entry only warns (scripts/guard-baseline.mjs), so merge order
// cannot break main.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'vitest';
import { checkBaseline } from '../../../../scripts/guard-baseline.mjs';

const repoRoot = path.resolve(__dirname, '../../../..');
const ROOTS = ['apps/mobile/src/app', 'apps/web/src/app'];
const SKIP = ['apps/web/src/app/api/'];

const BASELINE: Record<string, number> = {
  // Home's minute clock moves a finished event off the Now card.
  'apps/mobile/src/app/(tabs)/home/index.tsx': 1,
  'apps/web/src/app/home/summary-hero.tsx': 1,
};

const CLOCK = /\bsetInterval\(|\buse(?:Cook|Minute|SharedCook|Shared)Clock\(/g;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return files(full);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

/** The file without its comments: a comment may name a clock. */
function code(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

describe('screens keep no clock', () => {
  const counts = new Map<string, number>();
  for (const root of ROOTS) {
    for (const full of files(path.join(repoRoot, root))) {
      const rel = path.relative(repoRoot, full).split(path.sep).join('/');
      if (SKIP.some((s) => rel.startsWith(s))) continue;
      const n = (code(readFileSync(full, 'utf8')).match(CLOCK) ?? []).length;
      if (n > 0) counts.set(rel, n);
    }
  }

  it('adds no new clock to a route file', () => {
    checkBaseline({ name: 'clock-guard BASELINE', counts, baseline: BASELINE, fix: 'Read the time in a leaf through core useSharedClock (see this test\'s header)' });
  });
});
