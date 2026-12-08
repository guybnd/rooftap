// A worklet takes the values it reads when it is made. A shared value declared
// below a worklet that reads it is still undefined there, so the worklet throws
// on the UI thread ("Cannot read property 'value' of undefined") and closes the
// app (PR 848: the peel line's park reaction read `chosen` before it existed).
// Tests do not catch it, because their Reanimated stub runs no worklets.
//
// This guard fails when a component reads `x.value` above `const x = useSharedValue(...)`
// (or useDerivedValue) in the same component.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(__dirname, '..');

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) && !e.name.includes('.test.') ? [join(dir, e.name)] : [],
  );
}

const DECL = /const (\w+) = (?:useSharedValue|useDerivedValue)\b/g;
const COMPONENT_START = /\n(?:export )?(?:default )?function \w+|\n(?:export )?const \w+ = (?:React\.)?(?:forwardRef|memo)\b/g;

export function readsBeforeDeclared(src: string): string[] {
  const found: string[] = [];
  for (const m of src.matchAll(DECL)) {
    const name = m[1];
    const before = src.slice(0, m.index);
    const starts = [...before.matchAll(COMPONENT_START)].map((s) => s.index ?? 0);
    const from = starts.length ? starts[starts.length - 1] : 0;
    if (new RegExp(`\\b${name}\\.value\\b`).test(before.slice(from))) found.push(name);
  }
  return found;
}

describe('shared values are declared before a worklet reads them', () => {
  it('catches a read above the declaration', () => {
    const bad = `\nfunction Row() {\n  useAnimatedReaction(() => chosen.value, () => {});\n  const chosen = useSharedValue(-1);\n}\n`;
    expect(readsBeforeDeclared(bad)).toEqual(['chosen']);
  });

  it('no ui file reads a shared value above its declaration', () => {
    const offenders = files(SRC).flatMap((f) => readsBeforeDeclared(readFileSync(f, 'utf8')).map((n) => `${relative(SRC, f)}: ${n}`));
    expect(offenders).toEqual([]);
  });
});
