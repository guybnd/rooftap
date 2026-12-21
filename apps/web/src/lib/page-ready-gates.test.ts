// A page shows its loading shape until core `pageReady` says it can draw
// (packages/core/src/data/page-ready.ts, HOUP-983). The rule used to be copied
// by hand into some 40 pages as `!storeLoaded && rows.length === 0`, so a change
// to it (HOUP-968: draw the saved copy before the server answers) meant 40
// edits and missed pages. This test fails on a new hand-written copy.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '../../../..');

// Each entry says why its gate is not the page-ready rule.
const ALLOWED: Record<string, string> = {
  // Documents waits on its own fetch (cost and grocery files), not on rows, and
  // its store flag is useStoreDrawable, which already counts the saved copy.
  'apps/mobile/src/app/(tabs)/documents/index.tsx': 'waits on its document fetch',
};

// `!storeLoaded && ...`, `!api.loaded && ...`, `(... || !storeLoaded) && rows.length === 0`.
const HAND_GATES = [/![\w.]*[lL]oaded\s*&&/, /[lL]oaded\)\s*&&\s*[\w.]+\.length\s*===\s*0/];

function sourceFiles(): string[] {
  const out = execFileSync('git', ['ls-files', 'apps/web/src', 'apps/mobile/src', 'packages/ui/src'], { cwd: repoRoot, encoding: 'utf8' });
  return out
    .split('\n')
    .filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f) && existsSync(path.join(repoRoot, f)));
}

describe('pages gate their loading shape through pageReady', () => {
  const hits: string[] = [];
  for (const file of sourceFiles()) {
    const lines = readFileSync(path.join(repoRoot, file), 'utf8').split('\n');
    lines.forEach((line, i) => {
      if (HAND_GATES.some((re) => re.test(line))) hits.push(`${file}:${i + 1}`);
    });
  }

  it('has no hand-written "not loaded and no rows" gate', () => {
    const fresh = hits.filter((hit) => !(hit.slice(0, hit.lastIndexOf(':')) in ALLOWED));
    expect(fresh, 'Use pageReady(loaded, rows) from @homeup/core').toEqual([]);
  });

  it('keeps ALLOWED as small as the code', () => {
    const files = new Set(hits.map((hit) => hit.slice(0, hit.lastIndexOf(':'))));
    expect(Object.keys(ALLOWED).filter((file) => !files.has(file)), 'Delete these ALLOWED entries').toEqual([]);
  });
});
