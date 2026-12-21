// A gesture built in a component's body (`const pan = Gesture.Pan()...`) is a
// new gesture object on every render, and GestureDetector then tears down and
// rebuilds the native handler each time: a list of rows that each build a
// swipe pays it for every row on every render of the screen. Build gestures
// inside `React.useMemo`, keyed on what the gesture checks, and read callbacks
// that change each render through a ref (packages/ui slide-to-complete.tsx):
//
//   const onDoneRef = React.useRef(onDone);
//   onDoneRef.current = onDone;
//   const done = React.useCallback(() => onDoneRef.current(), []);
//   const pan = React.useMemo(() => Gesture.Pan().onEnd(() => { 'worklet'; runOnJS(done)(); }), [done]);
//
// The check: every `Gesture.<Builder>(` call in apps/mobile/src and
// packages/ui/src must sit inside the open parentheses of a `useMemo(` call.
// It tracks parentheses over the file with comments and strings taken out,
// so a builder inside a helper function, a hook or a JSX prop counts as not
// memoised. BASELINE counts the builders left outside useMemo per file. It
// only shrinks: memoise them and lower or delete the file's count. A stale entry only
// warns (scripts/guard-baseline.mjs), so merge order cannot break main.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkBaseline } from '../../../../scripts/guard-baseline.mjs';

const repoRoot = path.resolve(__dirname, '../../../..');
const ROOTS = ['apps/mobile/src', 'packages/ui/src'];

const BASELINE: Record<string, number> = {
  // Another batch owns these files (its loop and lift work); memoise them there.
  'apps/mobile/src/components/nav/section-switcher-sheet.tsx': 2,
  'packages/ui/src/components/swipe-actions.tsx': 7,
  // The flick's enabled() reads a ref (queued.current) during render: needs a shared value first.
  'packages/ui/src/components/now-card-stack.tsx': 1,
};

const BUILDER = /\bGesture\.[A-Z]\w*\(/g;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return files(full);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

/** The code with comments and string contents blanked, same length, so parentheses in them do not count. */
export function blank(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:\\])\/\/.*$/gm, (m, pre: string) => pre + ' '.repeat(m.length - pre.length))
    .replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g, (m) => `'${' '.repeat(m.length - 2)}'`);
}

/** How many gesture builders in this source are not inside a useMemo( call. */
export function looseBuilders(source: string): number {
  const code = blank(source);
  const starts = new Set([...code.matchAll(BUILDER)].map((m) => m.index));
  const open: boolean[] = []; // one entry per open '(': is it a useMemo( call?
  let memoDepth = 0;
  let loose = 0;
  for (let i = 0; i < code.length; i++) {
    if (starts.has(i) && memoDepth === 0) loose++;
    const c = code[i];
    if (c === '(') {
      const memo = /\buseMemo\s*$/.test(code.slice(Math.max(0, i - 20), i));
      open.push(memo);
      if (memo) memoDepth++;
    } else if (c === ')' && open.length) {
      if (open.pop()) memoDepth--;
    }
  }
  return loose;
}

describe('gestures are built once, in useMemo', () => {
  const counts = new Map<string, number>();
  for (const root of ROOTS) {
    for (const full of files(path.join(repoRoot, root))) {
      const rel = path.relative(repoRoot, full).split(path.sep).join('/');
      const text = readFileSync(full, 'utf8');
      if (!text.includes('Gesture.')) continue;
      const n = looseBuilders(text);
      if (n > 0) counts.set(rel, n);
    }
  }

  it('finds a builder outside useMemo and passes one inside', () => {
    expect(looseBuilders('const pan = Gesture.Pan().onEnd(() => {});')).toBe(1);
    expect(looseBuilders('const pan = React.useMemo(() => Gesture.Pan().onEnd(() => {}), []);')).toBe(0);
    expect(looseBuilders('const g = useMemo(() => Gesture.Race(a, b), [a]); const t = Gesture.Tap();')).toBe(1);
    expect(looseBuilders('// Gesture.Pan() in a comment\nconst s = "Gesture.Tap()";')).toBe(0);
  });

  it('builds no new gesture outside useMemo', () => {
    checkBaseline({ name: 'gesture-memo-guard BASELINE', counts, baseline: BASELINE, fix: 'Build the gesture in React.useMemo (see this test\'s header)' });
  });
});
