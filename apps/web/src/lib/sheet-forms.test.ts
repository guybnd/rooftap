// An add or edit sheet is only its fields. What the fields start with, what
// they do to each other and the row they save live in one core hook per item
// (useTaskForm, useCostForm, useEventForm, ...), built on useItemForm
// (packages/core/src/hooks/use-item-form.ts), which starts the form again at
// each opening. A sheet with a form of its own needs `useState`, so this test
// counts those in every sheet that draws an ItemFormSheet or ItemSheet. The
// baseline only shrinks.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkBaseline } from '../../../../scripts/guard-baseline.mjs';

const repoRoot = path.resolve(__dirname, '../../../..');

// What was left when the rule arrived (2026-12-23). Move a sheet to a core hook, then lower or delete its line.
const BASELINE: Record<string, number> = {
  'apps/mobile/src/components/contacts/contact-form-sheet.tsx': 1,
  'apps/mobile/src/components/places/place-form-sheet.tsx': 1,
  'apps/mobile/src/features/appointments/appointment-modal.tsx': 7,
  'apps/mobile/src/features/bins/setup-sheet.tsx': 5,
  'apps/mobile/src/features/insurance/policy-form-sheet.tsx': 2,
  'apps/mobile/src/features/recipes/recipe-form-sheet.tsx': 1,
  'apps/mobile/src/features/tasks/household-task-modal.tsx': 1,
  'apps/web/src/app/bins/setup-sheet.tsx': 4,
  'apps/web/src/app/tasks/household-task-modal.tsx': 1,
};

/** Edit forms that do not need mergeEdit, and why. */
const SAVES_SAFELY: Record<string, string> = {
  'packages/core/src/modules/documents/use-document-form.ts': 'documentEditPatch compares with the document as it opened',
  'packages/core/src/modules/recipes/use-ingredient-form.ts': 'hands up a patch of its three fields, not a row',
  'packages/core/src/modules/shopper/use-scout-form.ts': 'only starts a new search, never edits one',
  'packages/core/src/modules/shopper/use-shopper-item.ts': 'its form only adds a price, never edits one',
};

/** The state one file keeps itself. */
export function ownStates(source: string): number {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/[^\n]*/g, '$1');
  return (code.match(/\buse(State|Reducer)\s*[(<]/g) ?? []).length;
}

/** Every file named as a sheet or modal that draws a form. */
function sheets(): string[] {
  const out = execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'apps/web/src', 'apps/mobile/src'], { cwd: repoRoot, encoding: 'utf8' });
  return out
    .split('\n')
    .filter((f) => /-(sheet|modal)\.tsx$/.test(f) && !f.startsWith('apps/web/src/components/ui/') && existsSync(path.join(repoRoot, f)))
    .filter((f) => /<(ItemFormSheet|ItemSheet)\b/.test(readFileSync(path.join(repoRoot, f), 'utf8')));
}

describe('add and edit sheets keep their form in core', () => {
  it('counts a state of the sheet, not one named in a comment', () => {
    expect(ownStates("const [name, setName] = useState('');\n// useState(x)\nconst [a, b] = React.useState<string>('');")).toBe(2);
  });

  it('no sheet gains a form of its own', () => {
    const files = sheets();
    expect(files.length).toBeGreaterThan(30);
    const counts = Object.fromEntries(files.map((f) => [f, ownStates(readFileSync(path.join(repoRoot, f), 'utf8'))]).filter(([, n]) => Number(n) > 0)) as Record<string, number>;
    checkBaseline({
      name: 'sheet with a form of its own',
      counts,
      baseline: BASELINE,
      fix: 'put what the sheet holds and saves in a core hook built on useItemForm, so both apps share it',
    });
  });

  // A sheet that writes its whole form puts back whatever someone else changed
  // while it was open (GROC-4 and GROC-5 in the 2026-12-23 bug hunt).
  it('an edit form saves only what was changed in it', () => {
    const dir = 'packages/core/src/modules';
    const forms = execFileSync('git', ['ls-files', '-co', '--exclude-standard', dir], { cwd: repoRoot, encoding: 'utf8' })
      .split('\n')
      .filter((f) => /\.ts$/.test(f) && !/\.test\.ts$/.test(f) && existsSync(path.join(repoRoot, f)))
      .filter((f) => /export function use\w+Form\(/.test(readFileSync(path.join(repoRoot, f), 'utf8')));
    expect(forms.length).toBeGreaterThan(12);
    const whole = forms.filter((f) => !/\bmergeEdit\b/.test(readFileSync(path.join(repoRoot, f), 'utf8')) && !(f in SAVES_SAFELY));
    expect(whole, 'save the row as it is now with only the changes: mergeEdit(liveRow(store$, item), before, after) from data/edited-row.ts').toEqual([]);
  });
});
