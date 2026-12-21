// A list row that is a plain function draws again every time its screen
// does: a keystroke in a search, a sheet opening, a clock tick redraws every
// row on the page. The shared answer is `memoRow` from @homeup/ui: the row
// draws again only when what it shows changes, and its callbacks may still be
// fresh closures. So every exported component in features/ and components/
// whose name ends in `Row` or `Card` is exported through memoRow:
//
//   function TaskRowView(props: TaskRowProps) { ... }
//   export const TaskRow = memoRow(TaskRowView);
//
// `React.memo(...)` also passes, for a row that needs its own compare (say
// why in a comment). BASELINE lists the rows left as plain functions, each
// with a one-line reason. It only shrinks: wrap the row and delete its line.
// A stale line only warns (scripts/guard-baseline.mjs), so merge order cannot
// break main.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'vitest';
import { checkBaseline } from '../../../../scripts/guard-baseline.mjs';

const src = path.resolve(__dirname, '..');
const ROOTS = ['features', 'components'];

/** `<file under src>#<component>` -> why it stays a plain function. */
const BASELINE: Record<string, string> = {};

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return files(full);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

const PLAIN = /^export (?:default )?function ([A-Z]\w*(?:Row|Card))\b/gm;
const CONST = /^export const ([A-Z]\w*(?:Row|Card))\b[^=]*=\s*(.*)$/gm;
const MEMO = /^(?:memoRow\(|React\.memo\(|memo\()/;

function plainRows(): string[] {
  const out: string[] = [];
  for (const root of ROOTS) {
    for (const full of files(path.join(src, root))) {
      const rel = path.relative(src, full).split(path.sep).join('/');
      const text = readFileSync(full, 'utf8');
      for (const m of text.matchAll(PLAIN)) out.push(`${rel}#${m[1]}`);
      for (const m of text.matchAll(CONST)) if (!MEMO.test(m[2])) out.push(`${rel}#${m[1]}`);
    }
  }
  return out.sort();
}

describe('list rows are memoised through memoRow', () => {
  const plain = plainRows();

  it('exports every Row and Card through memoRow', () => {
    checkBaseline({
      name: 'row-memo-guard BASELINE',
      counts: new Set(plain),
      baseline: Object.keys(BASELINE),
      fix: 'Export these through memoRow from @homeup/ui (see this test\'s header)',
    });
  });
});
