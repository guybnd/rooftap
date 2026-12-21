// Screens read synced stores through useRows (packages/core/src/data/use-rows.ts).
// Reading `Object.values(store$.get())` by hand lets unreadable rows through
// (#386, #483, #547, #653, #661) and, inside use$, builds a new array every
// render, so effects that depend on it loop (#630, #671). This test fails on
// a new hand-written read.
//
// BASELINE holds the reads that were left when useRows arrived (2026-11-08),
// mostly ones that sort or use .find. It only shrinks: move a read to useRows
// (sort with useMemo on its result) and lower or delete the file's count.
// Reads outside render, in a callback, use readableRows(store$.peek()).
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '../../../..');

const ALLOWED = new Set(['packages/core/src/data/use-rows.ts', 'packages/core/src/data/create-group-store.ts']);

const BASELINE: Record<string, number> = {
  'apps/mobile/src/app/(tabs)/groceries/index.tsx': 1,
  'apps/mobile/src/app/(tabs)/shopper/index.tsx': 1,
  'apps/mobile/src/app/checklists/[id].tsx': 1,
  'apps/mobile/src/app/checklists/new.tsx': 1,
  'apps/mobile/src/app/checklists/templates.tsx': 1,
  'apps/mobile/src/app/shopper/scout/archived.tsx': 1,
  'apps/mobile/src/features/calendar/document-calendar-flow.tsx': 1,
  'apps/mobile/src/features/homesearch/apartment-appointment.tsx': 2,
  'apps/mobile/src/features/homesearch/apartment-card.tsx': 1,
  'apps/mobile/src/features/homesearch/apartment-comments.tsx': 1,
  'apps/mobile/src/features/homesearch/checklist-scoring.tsx': 1,
  'apps/web/src/app/checklists/[id]/page.tsx': 1,
  'apps/web/src/app/checklists/new/page.tsx': 2,
  'apps/web/src/app/checklists/page.tsx': 1,
  'apps/web/src/app/checklists/templates/page.tsx': 2,
  'apps/web/src/app/groceries/page.tsx': 1,
  'apps/web/src/app/shopper/page.tsx': 1,
  'apps/web/src/app/shopper/scout/archived/page.tsx': 1,
  'apps/web/src/app/~offline/page.tsx': 1,
  'apps/web/src/components/apartment-appointment.tsx': 1,
  'apps/web/src/components/apartment-comments.tsx': 1,
  'apps/web/src/components/capture/capture-sheet.tsx': 7,
  'apps/web/src/components/checklist-scoring.tsx': 1,
  'apps/web/src/components/documents/document-calendar-flow.tsx': 1,
};

const HAND_READ = /Object\.values\([A-Za-z0-9_.]*\$\.get\(\)/g;

function sourceFiles(): string[] {
  const out = execFileSync('git', ['ls-files', 'apps/web/src', 'apps/mobile/src', 'packages/core/src', 'packages/ui/src'], { cwd: repoRoot, encoding: 'utf8' });
  // existsSync: a file deleted in the working tree but still tracked is not code any more.
  return out
    .split('\n')
    .filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f) && !ALLOWED.has(f) && existsSync(path.join(repoRoot, f)));
}

describe('store reads go through useRows', () => {
  const counts = new Map<string, number>();
  for (const file of sourceFiles()) {
    const n = (readFileSync(path.join(repoRoot, file), 'utf8').match(HAND_READ) ?? []).length;
    if (n > 0) counts.set(file, n);
  }

  it('adds no new hand-written store read', () => {
    const over = [...counts].filter(([file, n]) => n > (BASELINE[file] ?? 0)).map(([file, n]) => `${file}: ${n} (baseline ${BASELINE[file] ?? 0})`);
    expect(over, 'Read the store with useRows from @homeup/core instead').toEqual([]);
  });

  it('keeps the baseline as small as the code', () => {
    const stale = Object.entries(BASELINE)
      .filter(([file, n]) => (counts.get(file) ?? 0) < n)
      .map(([file, n]) => `${file}: now ${counts.get(file) ?? 0}, baseline ${n}`);
    expect(stale, 'Lower or delete these BASELINE entries').toEqual([]);
  });
});

// A use$ selector that builds an array from a whole store, such as
// `use$(() => Object.values(store$.get()).filter(...))`, `use$(() => live(store$.get()))` or
// `use$(() => ids.map((id) => store$.get()?.[id]).filter(...))`,
// hands back a new array on every render and on every change to any row of the store. Every
// useMemo, useCallback and effect that lists it then reruns each render, and every memoised
// row under it redraws (#630, #671, HOUP-959). useRows returns the same array until one of
// the component's own rows changes. A selector that ends in .find, .reduce, .some, .every or
// .length returns a row or a number, so it is not counted.
//
// NEW_ARRAY_BASELINE holds the selectors left when this check arrived (2026-12-20). It only
// shrinks: move a read to useRows (useMemo on its result for a sort or a map) and lower or
// delete the file's count.
const NEW_ARRAY_BASELINE: Record<string, number> = {
  'apps/mobile/src/app/(tabs)/groceries/index.tsx': 1,
  'apps/mobile/src/app/(tabs)/shopper/index.tsx': 1,
  'apps/mobile/src/app/checklists/[id].tsx': 1,
  'apps/mobile/src/app/checklists/new.tsx': 1,
  'apps/mobile/src/app/checklists/templates.tsx': 1,
  'apps/mobile/src/app/shopper/scout/archived.tsx': 1,
  'apps/mobile/src/components/capture/capture-sheet.tsx': 4,
  'apps/mobile/src/features/calendar/document-calendar-flow.tsx': 1,
  'apps/mobile/src/features/costs/cost-documents.tsx': 1,
  'apps/mobile/src/features/homesearch/apartment-comments.tsx': 1,
  'apps/mobile/src/features/homesearch/checklist-scoring.tsx': 1,
  'apps/web/src/app/checklists/[id]/page.tsx': 1,
  'apps/web/src/app/checklists/new/page.tsx': 2,
  'apps/web/src/app/checklists/page.tsx': 1,
  'apps/web/src/app/checklists/templates/page.tsx': 2,
  'apps/web/src/app/groceries/page.tsx': 2,
  'apps/web/src/app/shopper/page.tsx': 1,
  'apps/web/src/app/shopper/scout/archived/page.tsx': 1,
  'apps/web/src/app/~offline/page.tsx': 8,
  'apps/web/src/components/apartment-comments.tsx': 1,
  'apps/web/src/components/capture/capture-sheet.tsx': 7,
  'apps/web/src/components/checklist-scoring.tsx': 1,
  'apps/web/src/components/documents/document-calendar-flow.tsx': 1,
};

const STORE_READ = /Object\.values\(|\blive\w*\(|\breadableRows\(/;
// Rows looked up by id and then mapped or filtered: `use$(() => ids.map((id) => store$.get()?.[id]).filter(...))`.
const KEYED_READ = /\$\.get\(\)/;
const ARRAY_METHOD = /\.(filter|map|flatMap|sort)\(/;
const NOT_AN_ARRAY = /\.(find|reduce|some|every)\(|\.length\b/;

function buildsArray(selector: string): boolean {
  if (NOT_AN_ARRAY.test(selector)) return false;
  return STORE_READ.test(selector) || (KEYED_READ.test(selector) && ARRAY_METHOD.test(selector));
}

/** The text of each `use$(() => ...)` selector in `source`, up to its closing parenthesis. */
function arrowSelectors(source: string): string[] {
  const out: string[] = [];
  const start = /use\$\(\s*\(\)\s*=>/g;
  for (let m = start.exec(source); m; m = start.exec(source)) {
    let depth = 1;
    let i = m.index + m[0].indexOf('(') + 1;
    for (; i < source.length && depth > 0; i++) {
      if (source[i] === '(') depth++;
      else if (source[i] === ')') depth--;
    }
    out.push(source.slice(m.index, i));
  }
  return out;
}

describe('use$ selectors build no new array from a whole store', () => {
  const counts = new Map<string, number>();
  for (const file of sourceFiles()) {
    const n = arrowSelectors(readFileSync(path.join(repoRoot, file), 'utf8')).filter(buildsArray).length;
    if (n > 0) counts.set(file, n);
  }

  it('adds no new array-building use$ selector', () => {
    const over = [...counts].filter(([file, n]) => n > (NEW_ARRAY_BASELINE[file] ?? 0)).map(([file, n]) => `${file}: ${n} (baseline ${NEW_ARRAY_BASELINE[file] ?? 0})`);
    expect(over, 'Read the store with useRows from @homeup/core instead').toEqual([]);
  });

  it('keeps the baseline as small as the code', () => {
    const stale = Object.entries(NEW_ARRAY_BASELINE)
      .filter(([file, n]) => (counts.get(file) ?? 0) < n)
      .map(([file, n]) => `${file}: now ${counts.get(file) ?? 0}, baseline ${n}`);
    expect(stale, 'Lower or delete these NEW_ARRAY_BASELINE entries').toEqual([]);
  });
});
