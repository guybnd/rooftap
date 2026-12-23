// Picking one of a few views has two shapes on the web, the phone app's own
// (Guy's pick "two shapes", 2026-12-23): SegmentedControl, one joined bar for
// plain words, and StickerTabs, for tabs that hold an icon or numbers. A
// screen that draws its own tab row is one more control for a new theme to
// restyle, so this test fails on a hand-drawn `role="tab"`.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = path.resolve(__dirname, '..');

const ALLOWED: Record<string, string> = {
  'components/ui/sticker-tabs.tsx': 'the shared part',
  'components/assistant-chat-popup.tsx': "the Assistant's chat chips: open chats, not views of one page",
};

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return name === 'landing' ? [] : files(full);
    return /\.tsx$/.test(name) && !/\.test\.tsx$/.test(name) ? [full] : [];
  });
}

describe('tab shapes', () => {
  it('no screen draws a tab row of its own', () => {
    const found = files(SRC)
      .map((f) => path.relative(SRC, f).split(path.sep).join('/'))
      .filter((rel) => !ALLOWED[rel] && /role=(?:["']tab(?:list)?["']|\{[^}]*["']tab(?:list)?["'])/.test(readFileSync(path.join(SRC, rel), 'utf8')));
    expect(found, 'Use SegmentedControl (plain words) or StickerTabs (an icon or numbers)').toEqual([]);
  });
});
