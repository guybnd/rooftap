// A picked lift move (More, Comment, Mine) starts as the sticker drops back, never after the drop has
// come to rest. Waiting for the settle spring's "done" put about a second in front of every sheet that
// a move opens (Guy, Dec 21: "pressing More to go into a cards details takes a significant time to
// load"; 2 s tap to sheet on a Pixel 8, HOUP-937). This reads the shared lift (packages/ui pop-lift.tsx),
// which every list's held row uses, so no list can bring the wait back.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(__dirname, '../../../../packages/ui/src/components/pop-lift.tsx'), 'utf8').replace(/\/\/[^\n]*/g, '');

describe('a picked lift move starts at once', () => {
  it('calls the move before the drop-back spring, not in its done callback', () => {
    // The pick's drop back: the settle that follows the pick wait.
    const pick = src.indexOf('POP_LIFT.pickWaitMs');
    const settle = src.lastIndexOf('up.value = withSpring(0, SETTLE, (finished) => {', pick);
    expect(settle).toBeGreaterThan(-1);
    const before = src.slice(Math.max(0, settle - 300), settle);
    expect(before).toMatch(/act\.onPress\(\);/);
    const callback = src.slice(settle, src.indexOf('});', settle));
    expect(callback).not.toMatch(/onPress|runOnJS\(finish\)/);
  });
});
