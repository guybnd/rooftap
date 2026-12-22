// Long lists are capped or virtual (HOUP-1030, speed rule 3).
// The shared list card (ListGroup, phone and web) shows core LIST_ROWS rows and
// a "Show N more items" row by default. A list can set `cap={false}` to show
// every row; each one is counted here against a baseline that only shrinks
// (scripts/guard-baseline.mjs). A long list that must show every row is a
// virtual list (FlashList) instead; a short one needs no opt-out.
//
// BASELINE (2026-12-21): the drag-to-reorder list, whose drag needs every
// row's place to land on; and the lists that fold themselves with their own
// Show more / Show less (What's new history, Occasions, the helper brief). A
// follow-up moves those onto the card's own cap.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'vitest';
import { checkBaseline } from '../../../../scripts/guard-baseline.mjs';

const repoRoot = path.resolve(__dirname, '../../../..');

const BASELINE: Record<string, number> = {
  'apps/mobile/src/app/(tabs)/occasions/index.tsx': 3,
  'apps/mobile/src/components/whats-new/whats-new-list.tsx': 1,
  'apps/mobile/src/features/assistant/helper-brief.tsx': 1,
  'apps/web/src/app/assistant/helper-brief.tsx': 1,
  'apps/web/src/app/occasions/page.tsx': 3,
  'apps/web/src/components/whats-new.tsx': 1,
  'packages/ui/src/components/reorderable-list.tsx': 1,
};

// Any ListGroup cap that is not a plain number up to LIST_ROWS: false, a name, Infinity, a big number.
const OPT_OUT = /<ListGroup\b[^>]*?\bcap=\{(?!\s*(?:[1-9]|1\d|2[0-5])\s*\})[^}]*\}/g;

describe('long lists are capped or virtual', () => {
  it('adds no list that opts out of the cap', () => {
    const out = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'apps/mobile/src', 'apps/web/src', 'packages/ui/src'], { cwd: repoRoot, encoding: 'utf8' });
    const counts = new Map<string, number>();
    for (const file of new Set(out.split('\n'))) {
      if (!/\.tsx$/.test(file) || /\.test\.tsx$/.test(file)) continue;
      let text: string;
      try {
        text = readFileSync(path.join(repoRoot, file), 'utf8');
      } catch {
        continue;
      }
      const n = (text.match(OPT_OUT) ?? []).length;
      if (n > 0) counts.set(file, n);
    }
    checkBaseline({
      name: 'list-caps BASELINE',
      counts,
      baseline: BASELINE,
      fix: 'Keep the default cap (Show more), or draw a long list with FlashList (speed rule 3)',
    });
  });
});
