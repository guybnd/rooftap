// A "Just me" row shows its lock wherever it shows (HOUP-1060).
//
// On the phone, in Pop, AssigneePicker shows a private row's owner's face, not
// a lock (rowmarks A), so the lock by the title is the only sign the row is
// private. The lock lives in the shared ListItemTitle (`justMe`, packages/ui
// list-item.tsx). Home's to-do row once passed `isPrivate` to the picker but
// drew no title lock, so a Just me to-do on Home looked shared with you.
//
// The rule: a phone file passes `justMe=` to a ListItemTitle at least as many
// times as it passes `isPrivate=` to an AssigneePicker.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '../../../..');

// The picker itself hands `isPrivate` on to its own sheet.
const SKIP = new Set(['packages/ui/src/components/assignee-picker.tsx']);

describe('Just me rows show their lock', () => {
  it('every phone row that passes isPrivate to the picker also passes justMe to its title', () => {
    const out = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'apps/mobile/src', 'packages/ui/src'], { cwd: repoRoot, encoding: 'utf8' });
    const gaps: string[] = [];
    for (const file of new Set(out.split('\n'))) {
      if (!/\.tsx$/.test(file) || /\.test\.tsx$/.test(file) || SKIP.has(file)) continue;
      let text: string;
      try {
        text = readFileSync(path.join(repoRoot, file), 'utf8');
      } catch {
        continue;
      }
      // A tag's props may hold arrow functions, so `=>` does not end the tag.
      const pickers = (text.match(/<AssigneePicker\b(?:[^>]|=>)*?\bisPrivate[=\s/>]/g) ?? []).length;
      if (pickers === 0) continue;
      const titles = (text.match(/<ListItemTitle\b(?:[^>]|=>)*?\bjustMe[=\s/>]/g) ?? []).length;
      if (titles < pickers) gaps.push(`${file}: ${pickers} rows pass isPrivate, ${titles} titles pass justMe`);
    }
    expect(gaps, 'Pass justMe={...} to the row\'s ListItemTitle so the lock shows (packages/ui list-item.tsx)').toEqual([]);
  });
});
