import { describe, expect, it } from 'vitest';
import { canBeMade, matchIngredientToGrocery, recipeHaveCount } from './recipes';
import { groceryMatchIndex, matchFromIndex, recipeHaveStatus, recipeHaveStatusById, sameMembers } from './have-status';
import type { GroceryItem, RecipeIngredient } from '../../types';

// Equivalence: the indexed one-pass helpers give exactly what recipeHaveCount,
// canBeMade and matchIngredientToGrocery give, on a mixed set of cases.

function item(id: string, name: string, status: GroceryItem['status'], deleted = false): GroceryItem {
  return { id, name, status, deleted } as unknown as GroceryItem;
}

function ing(id: string, name: string, extra: Partial<RecipeIngredient> = {}): RecipeIngredient {
  return { id, recipe_id: 'r1', name, item_name: null, quantity: null, unit: null, position: 0, deleted: false, ...extra } as RecipeIngredient;
}

const items: GroceryItem[] = [
  item('g1', 'Eggs', 'have'),
  item('g2', ' eggs ', 'needed'), // same name, later: the first one wins
  item('g3', 'Tomatoes', 'needed'),
  item('g4', 'Feta', 'have', true), // deleted: never matches
  item('g5', 'feta', 'bought'),
  item('g6', 'Sugar', 'have'),
  item('g7', '', 'have'),
  item('g8', null as unknown as string, 'have'),
];

const ingredients: RecipeIngredient[] = [
  ing('i1', 'eggs'),
  ing('i2', 'Tomatoes'),
  ing('i3', 'Feta'),
  ing('i4', 'white sugar', { item_name: 'sugar' }),
  ing('i5', 'salt'),
  ing('i6', 'olive oil, salt and pepper'),
  ing('i7', 'cumin', { deleted: true }),
  ing('i8', '   '),
  ing('i9', 'unknown thing'),
];

const stapleSets: (ReadonlySet<string> | undefined)[] = [undefined, new Set(), new Set(['salt', 'pepper', 'olive oil'])];

function subsets<T>(xs: T[]): T[][] {
  return xs.map((_, i) => xs.slice(0, i + 1)).concat([[], xs.slice(2), xs.filter((_, i) => i % 2 === 0)]);
}

describe('matchFromIndex', () => {
  it('returns the same item as matchIngredientToGrocery', () => {
    const index = groceryMatchIndex(items);
    for (const name of ['eggs', 'EGGS ', 'feta', 'tomatoes', 'sugar', '', '   ', 'nothing', 'null']) {
      expect(matchFromIndex(name, index)).toBe(matchIngredientToGrocery(name, items));
    }
  });
});

describe('recipeHaveStatus', () => {
  it('matches recipeHaveCount and canBeMade for every case', () => {
    for (const list of subsets(ingredients)) {
      for (const groceries of [items, [], items.slice(0, 3)]) {
        for (const staples of stapleSets) {
          const status = recipeHaveStatus(list, groceryMatchIndex(groceries), staples);
          expect({ have: status.have, total: status.total }).toEqual(recipeHaveCount(list, groceries, staples));
          expect(status.canMake).toBe(canBeMade(list, groceries, staples));
        }
      }
    }
  });

  it('can make a recipe whose every ingredient is had or a staple', () => {
    const status = recipeHaveStatus([ing('a', 'eggs'), ing('b', 'salt')], groceryMatchIndex(items), new Set(['salt']));
    expect(status).toEqual({ have: 2, total: 2, canMake: true });
  });
});

describe('recipeHaveStatusById', () => {
  it('gives each recipe its own status, and [] ingredients for a recipe with none', () => {
    const byRecipe = new Map([
      ['r1', [ing('a', 'eggs')]],
      ['r2', [ing('b', 'tomatoes')]],
    ]);
    const out = recipeHaveStatusById(['r1', 'r2', 'r3', 'r1'], byRecipe, items);
    expect(out.get('r1')).toEqual({ have: 1, total: 1, canMake: true });
    expect(out.get('r2')).toEqual({ have: 0, total: 1, canMake: false });
    expect(out.get('r3')).toEqual({ have: 0, total: 0, canMake: false });
    expect(out.size).toBe(3);
  });
});

describe('sameMembers', () => {
  it('compares sets by their members', () => {
    expect(sameMembers(new Set(['a', 'b']), new Set(['b', 'a']))).toBe(true);
    expect(sameMembers(new Set(['a']), new Set(['b']))).toBe(false);
    expect(sameMembers(new Set(['a']), new Set(['a', 'b']))).toBe(false);
    expect(sameMembers(undefined, undefined)).toBe(true);
    expect(sameMembers(undefined, new Set())).toBe(false);
  });
});
