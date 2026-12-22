// A page reads from the server what no synced store holds (folders, links,
// legacy files, a library) through core useServerRead
// (packages/core/src/data/use-server-read.ts, HOUP-1042), which starts from
// the last answer and keeps the old object when the server answers the same.
// A page that hand-rolls the read instead (an async load callback that awaits
// Promise.all into its own state) starts empty on every open, draws once
// without the answer and again, rows and all, when it lands: the Documents
// page redrew and jumped about a second after it opened. This test counts
// those hand-rolled loads; the baseline only shrinks (the speed rules).
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'vitest';
import { checkBaseline } from '../../../../scripts/guard-baseline.mjs';

const repoRoot = path.resolve(__dirname, '../../../..');

// What was left when the rule arrived (2026-12-21). Only shrink: move a page
// onto useServerRead, then lower or delete its entry.
const BASELINE: Record<string, number> = {
  'apps/mobile/src/app/groceries/shelf-life.tsx': 1,
  'apps/web/src/app/groceries/page.tsx': 1,
  'apps/web/src/app/groceries/shelf-life/page.tsx': 1,
  'apps/web/src/lib/data-cache.tsx': 2,
};

/** The hand-rolled loads in one file: an async callback whose body awaits Promise.all. */
export function handRolledLoads(source: string): number {
  let count = 0;
  const start = /useCallback\(\s*async\b/g;
  for (let m = start.exec(source); m; m = start.exec(source)) {
    // The callback's body runs to its deps list (`}, [`).
    const end = source.indexOf('}, [', m.index);
    const body = source.slice(m.index, end === -1 ? undefined : end);
    if (/await\s+Promise\.all\(\s*\[/.test(body)) count++;
  }
  return count;
}

function sourceFiles(): string[] {
  const out = execFileSync('git', ['ls-files', 'apps/web/src', 'apps/mobile/src', 'packages/ui/src'], { cwd: repoRoot, encoding: 'utf8' });
  return out
    .split('\n')
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && existsSync(path.join(repoRoot, f)));
}

describe('pages read the server through useServerRead', () => {
  it('finds a hand-rolled load', () => {
    const load = 'const load = React.useCallback(async () => {\n  const [a, b] = await Promise.all([readA(), readB()]);\n  setA(a);\n}, [groupId]);';
    if (handRolledLoads(load) !== 1) throw new Error('the scan missed a hand-rolled load');
    if (handRolledLoads('const save = useCallback(async () => { await save(); }, []);') !== 0) throw new Error('the scan counted a plain callback');
  });

  it('has no new hand-rolled server load in a page', () => {
    const counts: Record<string, number> = {};
    for (const file of sourceFiles()) {
      const n = handRolledLoads(readFileSync(path.join(repoRoot, file), 'utf8'));
      if (n > 0) counts[file] = n;
    }
    checkBaseline({
      name: 'hand-rolled page server loads',
      counts,
      baseline: BASELINE,
      fix: 'Read through useServerRead from @homeup/core (data/use-server-read.ts): it starts from the last answer and draws again only when the answer changes.',
    });
  });
});
