// Guards HOUP-783: a flattened list (FlashList) draws each group row by row,
// and those rows were plain Views, so they took no part in the page's arrive
// (Pop's sweep, Graphite's rise): the header moved and the list snapped in.
// A screen that draws a card's frame slice (groupFrameClass or Pop's group
// frame) puts its rows in ListSlice from @homeup/ui, which makes each row a
// block of its page and moves a card's rows as one.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const src = path.resolve(__dirname, '..');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return files(full);
    return /\.tsx$/.test(name) && !/\.test\.tsx$/.test(name) ? [full] : [];
  });
}

describe('flattened list rows', () => {
  it('sit in ListSlice wherever a screen draws a card slice by hand', () => {
    const misses = files(path.join(src, 'app/(tabs)'))
      .filter((f) => {
        const text = readFileSync(f, 'utf8');
        return /\b(groupFrameClass|usePopGroupFrame)\(/.test(text) && !/<ListSlice\b/.test(text);
      })
      .map((f) => path.relative(src, f));
    expect(misses).toEqual([]);
  });
});
