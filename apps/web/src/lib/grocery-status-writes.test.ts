// "Got" on a grocery item is more than its status: it records the day (the
// trip's total and the shelf-life clock read it), what it cost, and drops the
// recipe note. Only core works that out (groceryStatusPatch in
// modules/groceries/grocery-items.ts). A place that writes `status` and
// `status_changed_at` itself skips part of it, which is how an item ticked on
// Home or by the Assistant once stayed out of the day's shop. This test finds
// such a write. A whole new row (it names its household) is not one.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '../../../..');
const ALLOWED = ['packages/core/src/modules/groceries/grocery-items.ts'];

/** An object that moves an item to a status by hand, not through groceryStatusPatch. */
export function movesGroceryByHand(source: string): boolean {
  const objects = source.match(/\{[^{};]*\bstatus_changed_at:[^{};]*\}/g) ?? [];
  return objects.some((o) => /\bstatus\b\s*[:,]/.test(o) && !/\bgroup_id\b/.test(o));
}

it('finds a grocery item moved by hand', () => {
  expect(movesGroceryByHand("patchRow(i.id, { status: 'have', status_changed_at: now, last_purchased_at: null })")).toBe(true);
  expect(movesGroceryByHand('const patch = { status, status_changed_at: new Date().toISOString() };')).toBe(true);
  expect(movesGroceryByHand('patchRow(i.id, groceryStatusPatch(status))')).toBe(false);
  expect(movesGroceryByHand("writeRow({ id, group_id: groupId, status: 'needed', status_changed_at: now })")).toBe(false);
});

it('only core grocery-items.ts decides what a grocery status change writes', () => {
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'apps/web/src', 'apps/mobile/src', 'packages/core/src', 'packages/ui/src', 'supabase/functions'], {
    cwd: repoRoot,
    encoding: 'utf8',
  })
    .split('\n')
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !ALLOWED.includes(f) && existsSync(path.join(repoRoot, f)));
  const found = files.filter((f) => movesGroceryByHand(readFileSync(path.join(repoRoot, f), 'utf8')));
  expect(found, 'write groceryStatusPatch (or applyGroceryDisposition for an item at hand)').toEqual([]);
});
