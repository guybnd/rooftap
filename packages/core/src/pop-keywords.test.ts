import { describe, expect, it } from 'vitest';
import { popKeywordIcon } from './pop-keywords';

describe('popKeywordIcon', () => {
  it('matches whole words in any case', () => {
    expect(popKeywordIcon('Dentist at 3')).toBe('Tooth');
    expect(popKeywordIcon('Put the bins out')).toBe('Trash');
    expect(popKeywordIcon("Mia's birthday")).toBe('Cake');
    expect(popKeywordIcon('Return library books')).toBe('Books');
  });
  it('skips words inside other words', () => {
    expect(popKeywordIcon('Invest savings')).toBeNull();
    expect(popKeywordIcon('Rental bond')).toBeNull();
    expect(popKeywordIcon('Bankside walk')).toBeNull();
  });
  it('answers null for empty titles', () => {
    expect(popKeywordIcon('')).toBeNull();
    expect(popKeywordIcon(undefined)).toBeNull();
  });
});
