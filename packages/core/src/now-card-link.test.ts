import { describe, expect, it, vi } from 'vitest';
import { createNowCardLink } from './now-card-link';

describe('createNowCardLink (HOUP-932)', () => {
  it('tells its listeners when the stack publishes', () => {
    const link = createNowCardLink<number>();
    const heard = vi.fn();
    const stop = link.subscribe(heard);
    const ranks = { pos: 3, rank0: 2, ids: ['a', 'b'] };
    link.set(ranks);
    link.set(ranks);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(link.get()).toBe(ranks);
    stop();
    link.set(null);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(link.get()).toBeNull();
  });
});
