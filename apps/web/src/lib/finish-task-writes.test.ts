// Finishing a to-do is more than a tick: a repeating one makes its next copy
// with everyone and its checklist, once, and Undo takes that back. Only core
// works that out (modules/household/finish-task.ts); a screen calls
// setTaskDone and an Assistant tool setTaskDoneOnServer. A place that writes
// `done` and `completed_at` itself skips all of it, which is how finishing
// through a checklist once stopped the repeat. This test finds such a write.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '../../../..');
const ALLOWED = ['packages/core/src/modules/household/finish-task.ts'];

/** An object that sets `done` together with a `completed_at` that is not plainly null. */
export function finishesByHand(source: string): boolean {
  const key = String.raw`\bcompleted_at:(?!\s*null\b)`;
  return new RegExp(String.raw`\bdone\b\s*[:,][^{};]*${key}|${key}[^{};]*,\s*done\b\s*[:,}]`).test(source);
}

it('finds a to-do finished by hand', () => {
  expect(finishesByHand('patchTask(t.id, { done: nowDone, completed_at: nowDone ? new Date().toISOString() : null })')).toBe(true);
  expect(finishesByHand('patch(id, { completed_at: now, done: true })')).toBe(true);
  expect(finishesByHand('const row = { done: false, completed_at: null, notes: null };')).toBe(false);
});

it('only core finish-task.ts decides what finishing a to-do writes', () => {
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'apps/web/src', 'apps/mobile/src', 'packages/core/src', 'packages/ui/src', 'supabase/functions'], {
    cwd: repoRoot,
    encoding: 'utf8',
  })
    .split('\n')
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !ALLOWED.includes(f) && existsSync(path.join(repoRoot, f)));
  const found = files.filter((f) => finishesByHand(readFileSync(path.join(repoRoot, f), 'utf8')));
  expect(found, 'call setTaskDone (core), or setTaskDoneOnServer in a tool').toEqual([]);
});
