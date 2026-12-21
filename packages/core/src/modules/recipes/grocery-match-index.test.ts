// matchIngredientToGrocery indexes each grocery list once (a Map per array) instead of scanning and
// lowercasing the list for every ingredient. These pin that the answers are the scan's answers.
import { describe, expect, it } from 'vitest';
import { matchIngredientToGrocery, norm } from './recipes';
import type { GroceryItem } from '../../types';

const item = (id: string, name: string, extra: Partial<GroceryItem> = {}) =>
  ({ id, name, deleted: false, status: 'needed', ...extra }) as GroceryItem;

/** The scan this replaced. */
const scan = (name: string, items: GroceryItem[]) => {
  const n = norm(name);
  if (!n) return null;
  return items.find((i) => !i.deleted && norm(i.name) === n) ?? null;
};

describe('matchIngredientToGrocery', () => {
  const items = [
    item('gone', 'Milk', { deleted: true }),
    item('milk', '  milk '),
    item('milk2', 'MILK'),
    item('eggs', 'Eggs'),
    item('blank', ''),
  ];

  it('gives the scan answer: case and spaces ignored, deleted skipped, the first live match wins', () => {
    for (const name of ['Milk', ' MILK', 'eggs', 'Egg', '', '   ', 'bread']) {
      expect(matchIngredientToGrocery(name, items), name).toBe(scan(name, items));
    }
    expect(matchIngredientToGrocery('milk', items)?.id).toBe('milk');
  });

  it('sees a new list as new', () => {
    expect(matchIngredientToGrocery('bread', items)).toBeNull();
    const next = [...items, item('bread', 'Bread')];
    expect(matchIngredientToGrocery('bread', next)?.id).toBe('bread');
  });
});
