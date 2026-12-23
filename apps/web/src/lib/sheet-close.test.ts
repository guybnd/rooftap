// A sheet's contents stay until it has slid away, and its save lands after
// that. One place waits for it: core hooks/use-sheet-value.ts (HOUP-1192). The
// apps held 28 timers of their own for this, and each was a chance to clear
// what the next sheet shows, or to lose a save when the page went first. This
// test fails a timer written by hand with the exit time in either app or in
// packages/ui. Use useSheetValue, or closeSheetThen and afterSheetLeaves where
// a menu makes room for another sheet.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '../../../..');

/** The lines that start a timer with the sheets' exit time. */
function exitTimers(file: string, source: string): number[] {
  if (!source.includes('MOTION_DURATIONS_MS')) return [];
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const lines: number[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && /(^|\.)setTimeout$/.test(node.expression.getText(tree)) && node.arguments[1]?.getText(tree).includes('MOTION_DURATIONS_MS.exit')) {
      lines.push(tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1);
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return lines;
}

describe('sheets that slide away', () => {
  it('wait in useSheetValue, never in a timer of their own', () => {
    const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'apps/web/src', 'apps/mobile/src', 'packages/ui/src'], { cwd: repoRoot, encoding: 'utf8' })
      .split('\n')
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f));
    const found = files.flatMap((file) => {
      let source: string;
      try {
        source = readFileSync(path.join(repoRoot, file), 'utf8');
      } catch {
        return []; // deleted in this checkout, not committed yet
      }
      return exitTimers(file, source).map((line) => `${file}:${line}`);
    });
    expect(found, 'Use useSheetValue, closeSheetThen or afterSheetLeaves (packages/core/src/hooks/use-sheet-value.ts)').toEqual([]);
  });

  it('are found on one line and over several, and other timers are not', () => {
    expect(exitTimers('a.tsx', 'setTimeout(() => setItem(null), MOTION_DURATIONS_MS.exit);')).toEqual([1]);
    expect(exitTimers('a.tsx', 'const close = () => {\n  window.setTimeout(() => {\n    save();\n  }, MOTION_DURATIONS_MS.exit + 20);\n};')).toEqual([2]);
    expect(exitTimers('a.tsx', 'setTimeout(show, 200); withTiming(0, { duration: MOTION_DURATIONS_MS.exit });')).toEqual([]);
  });
});
