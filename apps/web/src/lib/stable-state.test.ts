// Context providers keep fetched lists and maps in useStableState (core
// hooks/use-stable-state.ts), never in a bare useState. A provider that sets
// each fetch's freshly parsed array gets a new object even when nothing
// changed, so its memoised value changes and every consumer below it draws
// again (HOUP-980: the phone's data cache redrew ~119 consumers per fetch).
// useStableState keeps the old object while the content is the same.
//
// The test counts `useState<...[]>` and `useState<Record<...>>` in files
// that create a React context. BASELINE holds the ones left when the rule
// arrived (2026-12-20), mostly UI state rather than fetched data. It only
// shrinks: move a list to useStableState (or out of the provider) and lower
// or delete the file's count. A stale entry only warns
// (scripts/guard-baseline.mjs), so merge order cannot break main.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkBaseline } from '../../../../scripts/guard-baseline.mjs';

const repoRoot = path.resolve(__dirname, '../../../..');

const BASELINE: Record<string, number> = {
  'apps/mobile/src/features/assistant/chat-changes.tsx': 1,
  'apps/web/src/app/assistant/chat-changes.tsx': 1,
  'apps/web/src/components/ui/item-sheet.tsx': 2,
  'packages/ui/src/components/item-sheet.tsx': 2,
  'packages/ui/src/components/section-glow.tsx': 1,
};

const BARE_COLLECTION_STATE = /\buseState<[^>]*(\[\]|Record<)/g;

function providerFiles(): string[] {
  const out = execFileSync('git', ['ls-files', 'apps/web/src', 'apps/mobile/src', 'packages/core/src', 'packages/ui/src'], { cwd: repoRoot, encoding: 'utf8' });
  return out
    .split('\n')
    .filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f) && existsSync(path.join(repoRoot, f)));
}

describe('providers keep fetched collections in useStableState', () => {
  const counts = new Map<string, number>();
  for (const file of providerFiles()) {
    const src = readFileSync(path.join(repoRoot, file), 'utf8');
    if (!src.includes('createContext')) continue;
    const n = (src.match(BARE_COLLECTION_STATE) ?? []).length;
    if (n > 0) counts.set(file, n);
  }

  it('adds no new bare list or map state to a provider', () => {
    checkBaseline({ name: 'stable-state BASELINE', counts, baseline: BASELINE, fix: 'Keep the list in useStableState from @homeup/core' });
  });

  it('covers both data caches', () => {
    for (const file of ['apps/mobile/src/lib/data-cache.tsx', 'apps/web/src/lib/data-cache.tsx']) {
      const src = readFileSync(path.join(repoRoot, file), 'utf8');
      expect(src, file).toContain('createContext');
      expect(src, file).toContain('useStableState<');
    }
  });
});
