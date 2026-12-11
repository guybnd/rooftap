import { describe, expect, it } from 'vitest';
import { stillWhileSame } from './still-while';

describe('StillWhile', () => {
  it('skips redraws while held, also the one that turns the hold on', () => {
    expect(stillWhileSame({ still: false }, { still: true })).toBe(true);
    expect(stillWhileSame({ still: true }, { still: true })).toBe(true);
  });
  it('redraws when the hold is off, also the one that lets go', () => {
    expect(stillWhileSame({ still: true }, { still: false })).toBe(false);
    expect(stillWhileSame({ still: false }, { still: false })).toBe(false);
  });
});
