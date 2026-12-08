// Guards HOUP-739: a tab screen ends at the top of the tab bar, and the tab
// bar already pads the phone's bottom inset. A bar placed with
// `bottom: insets.bottom + N` inside a tab screen is lifted by the inset (and
// any guessed tab bar height) into the middle of the list. Floating bars on
// tab screens use FloatingBar from @homeup/ui instead.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const src = path.resolve(__dirname, '..');
// Mounted at the root layout, over the tab bar, so the inset is real there.
const ROOT_OVERLAYS = new Set(['features/assistant/chat-popup.tsx']);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return files(full);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

describe('tab screen bars', () => {
  it('never offset a bar by the bottom inset', () => {
    const hits = [path.join(src, 'app/(tabs)'), path.join(src, 'features'), path.join(src, 'components')]
      .flatMap(files)
      .filter((f) => !ROOT_OVERLAYS.has(path.relative(src, f).split(path.sep).join('/')))
      .flatMap((f) =>
        readFileSync(f, 'utf8')
          .split('\n')
          .map((line, i) => (/\bbottom(:\s*|=\{)insets\.bottom\b/.test(line) ? `${path.relative(src, f)}:${i + 1}` : null))
          .filter((x): x is string => x !== null)
      );
    expect(hits).toEqual([]);
  });
});
