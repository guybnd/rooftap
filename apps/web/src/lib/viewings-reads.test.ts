// A home search viewing counts only while its listing is there. Older apps
// deleted a listing and left its viewings, and each screen that read the
// viewings raw showed "2 viewings" with nothing to open. So a screen reads them
// through core useViewings (packages/core/src/modules/search/listings.ts).
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { checkBaseline } from '../../../../scripts/guard-baseline.mjs';

const repoRoot = path.resolve(__dirname, '../../../..');

// Reads the viewing of the listing it draws, so the listing is there. Only shrink.
const BASELINE: Record<string, number> = {
  'apps/web/src/components/apartment-card.tsx': 1,
};

/** The `useRows(store)` calls in one file on an `appointments$(...)` store with no `useViewings(` around them. */
export function rawViewingReads(source: string): number {
  let count = 0;
  for (const [, store] of source.matchAll(/const (\w+\$?) = appointments\$\(/g)) {
    const reads = new RegExp(`(useViewings\\(\\s*)?useRows(?:<\\w+>)?\\(\\s*${store.replace('$', '\\$')}\\s*[,)]`, 'g');
    for (const read of source.matchAll(reads)) if (!read[1]) count++;
  }
  return count;
}

it('tells a raw read from one through useViewings', () => {
  const store = 'const appts$ = appointments$(group?.id);\n';
  expect(rawViewingReads(`${store}const a = useRows(appts$);`)).toBe(1);
  expect(rawViewingReads(`${store}const a = useViewings(useRows(appts$), apartments);`)).toBe(0);
});

it('every screen reads viewings through useViewings', () => {
  const files = execFileSync('git', ['ls-files', 'apps/web/src', 'apps/mobile/src', 'packages/core/src'], { cwd: repoRoot, encoding: 'utf8' })
    .split('\n')
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && existsSync(path.join(repoRoot, f)));
  const counts = Object.fromEntries(files.map((f) => [f, rawViewingReads(readFileSync(path.join(repoRoot, f), 'utf8'))]));
  checkBaseline({
    name: 'raw viewing reads',
    counts,
    baseline: BASELINE,
    fix: 'read them with useViewings(useRows(appointments$), apartments) from @homeup/core',
  });
});
