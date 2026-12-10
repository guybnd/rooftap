import { describe, expect, it } from 'vitest';
import { listCards } from './list-cards';

describe('listCards (HOUP-783)', () => {
  it('puts a card’s rows and the label above it on one card', () => {
    const cards = listCards([
      { id: 'label:a' },
      { id: 'a1', pos: 'first' },
      { id: 'a2', pos: 'middle' },
      { id: 'a3', pos: 'last' },
      { id: 'label:b' },
      { id: 'b1', pos: 'only' },
      { id: 'c1', pos: 'first' },
      { id: 'c2', pos: 'last' },
      { id: 'label:empty' },
    ]);
    expect(Object.fromEntries(cards)).toEqual({
      'label:a': 'a1',
      a1: 'a1',
      a2: 'a1',
      a3: 'a1',
      'label:b': 'b1',
      b1: 'b1',
      c1: 'c1',
      c2: 'c1',
      'label:empty': 'label:empty',
    });
  });
});
