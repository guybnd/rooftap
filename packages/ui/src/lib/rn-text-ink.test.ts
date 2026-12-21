// Text on a Vapor bright block (a yellow, mint, pink or cyan card) is ink.
// A bright block says so through PopOnBlock, and only a Text that reads it
// gets the ink: the shared ui Text does, react-native's Text does not. The
// Now card, the pulse tiles and row titles drew react-native's Text, so their
// words stayed the night's white on yellow (HOUP-723, HOUP-724).
//
// A ui component that draws react-native's Text reads usePopBlockInk itself,
// or draws the ui Text instead. The files below predate this rule; the list
// only shrinks: fixing one means deleting its line. A stale line only warns
// (scripts/guard-baseline.mjs), so merge order cannot break main.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, it } from 'vitest';
import { checkBaseline } from '../../../../scripts/guard-baseline.mjs';

const BASELINE = new Set([
  'components/action-menu.tsx',
  'components/all-clear-stamp.tsx',
  'components/assignee-picker.tsx',
  'components/button.tsx',
  'components/card.tsx',
  'components/dialog-host.tsx',
  'components/done-stamp.tsx',
  'components/drag-number-field.tsx',
  'components/editable-text.tsx',
  'components/empty-state.tsx',
  'components/entity-comments.tsx',
  'components/grocery-glyph.tsx',
  'components/hero-lede.tsx',
  'components/item-form-sheet.tsx',
  'components/item-sheet.tsx',
  'components/moment.tsx',
  'components/no-group-state.tsx',
  'components/pill.tsx',
  'components/pop-lift.tsx',
  'components/popover-number-field.tsx',
  'components/portal-chip.tsx',
  'components/searchable-picker.tsx',
  'components/section-screen.tsx',
  'components/segmented-control.tsx',
  'components/sheet-row.tsx',
  'components/sheet.tsx',
  'components/slide-to-complete.tsx',
  'components/snooze-undercard.tsx',
  'components/swipe-actions.tsx',
  'components/tag-input.tsx',
  'components/toast.tsx',
  'components/word-pop.tsx',
]);

const SRC = join(__dirname, '..');
const RN_TEXT = /import \{[^}]*\bText\b[^}]*\} from 'react-native'/;

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.tsx') && !e.name.includes('.test.') ? [join(dir, e.name)] : [],
  );
}

describe('text on a Vapor block takes ink', () => {
  const offenders = files(SRC)
    .filter((f) => {
      const src = readFileSync(f, 'utf8');
      return RN_TEXT.test(src) && !src.includes('usePopBlockInk');
    })
    .map((f) => relative(SRC, f).split('\\').join('/'));

  it('no new ui component draws react-native Text without the block ink', () => {
    checkBaseline({ name: 'rn-text-ink BASELINE', counts: offenders, baseline: BASELINE, fix: 'Read usePopBlockInk, or draw the ui Text instead (see this test\'s header)' });
  });
});
