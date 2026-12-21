// A row inside a Pop sticker that sinks has no `active:` press class, so
// NativeWind keeps no press state for it and a press does not redraw the row
// (Guy's pick B, Dec 21). Any other row keeps its touch-down tint.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

describe('list item press class', () => {
  it('has no active: variant inside a sinking sticker, a tint elsewhere', async () => {
    const src = readFileSync(path.join(__dirname, '../components/list-item.tsx'), 'utf8');
    const body = src.slice(src.indexOf('export function listItemPressClass'));
    const fn = body.slice(0, body.indexOf('\n}') + 2);
    expect(fn).toMatch(/inSinkingSticker \? '' : 'active:bg-accent\/30'/);
    // The row passes whether it sinks (a scope and a handler) through this helper, never a hand-written active: class.
    expect(src).toMatch(/listItemPressClass\(!!press\)/);
    expect(src).not.toMatch(/active:bg-transparent/);
  });
});
