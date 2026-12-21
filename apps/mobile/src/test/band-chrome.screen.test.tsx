// The weather band's box is drawn from pieces that overlap (HOUP-1000). Each
// piece is solid, and the night wash's alpha sits on the group, so the
// overlaps never show as a darker cross or darker corners.
import * as React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { PopShrinkBandChrome, ThemeProvider, splitAlpha } from '@homeup/ui';

afterEach(cleanup);

describe('the weather band box', () => {
  it('splits a colour with alpha into a solid colour and its alpha', () => {
    expect(splitAlpha('#45DCFC33')).toEqual({ solid: '#45DCFC', alpha: 0x33 / 255 });
    expect(splitAlpha('#45DCFC')).toEqual({ solid: '#45DCFC', alpha: 1 });
  });

  it('draws every piece solid and puts the night wash on the group', () => {
    const r = render(
      <ThemeProvider themeId="pop-day">
        <PopShrinkBandChrome fill="#45DCFC33" radius={16} />
      </ThemeProvider>,
    );
    const html = r.container.innerHTML.toLowerCase();
    // No piece carries the see-through colour itself.
    expect(html).not.toMatch(/rgba\(69,\s*220,\s*252,\s*0\.2/);
    expect(html).toMatch(/rgba?\(69,\s*220,\s*252(,\s*1(\.0+)?)?\)|#45dcfc/);
    expect(html).toMatch(/opacity:\s*0\.2/);
  });
});
