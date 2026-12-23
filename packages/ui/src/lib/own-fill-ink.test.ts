// A piece with a fill of its own (a chip, a comment line) can stand on a
// bright night block. The block letters every Text inside it in ink, so the
// piece's words were ink on its own dark fill (HOUP-1155). Such a component
// wraps its content in PopOffBlock, or says its own block through PopOnBlock.
//
// The files below draw a fill and Text and never stood on a bright block when
// this rule came. The list only shrinks: before one goes on a block, wrap it
// and delete its line. A stale line only warns (scripts/guard-baseline.mjs).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'vitest';
import { checkBaseline } from '../../../../scripts/guard-baseline.mjs';

const BASELINE = new Set([
  'checklist-item-list.tsx',
  'cook-heads.tsx',
  'date-picker.tsx',
  'field-chip.tsx',
  'ingredient-name-input.tsx',
  'item-moves.tsx',
  'item-sheet.tsx',
  'load-failed.tsx',
  'new-comments-card.tsx',
  'now-card.tsx',
  'person-chip.tsx',
  'row-menu-sheet.tsx',
  'time-picker.tsx',
  'weather-pill.tsx',
]);

/** The row group is the block: its frame says so through PopOnBlock (theme/sketch.tsx). */
const BLOCKS = new Set(['list-item.tsx']);

const DIR = join(__dirname, '..', 'components');
const UI_TEXT = /import \{[^}]*\bText\b[^}]*\} from '\.\/text'/;
const OWN_FILL = /(?<![\w:-])bg-(?:muted|card|background|secondary|popover)\b/;

describe('a piece with its own fill keeps its own ink on a bright block', () => {
  const offenders = readdirSync(DIR)
    .filter((f) => f.endsWith('.tsx') && !f.includes('.test.') && !BLOCKS.has(f))
    .filter((f) => {
      const src = readFileSync(join(DIR, f), 'utf8');
      return UI_TEXT.test(src) && OWN_FILL.test(src) && !/<PopO(?:n|ff)Block\b/.test(src);
    });

  it('no new ui component draws Text on its own fill without PopOffBlock', () => {
    checkBaseline({ name: 'own-fill-ink BASELINE', counts: offenders, baseline: BASELINE, fix: "Wrap the content in PopOffBlock (see this test's header)" });
  });
});
