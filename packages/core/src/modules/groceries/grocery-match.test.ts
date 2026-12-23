// The one name match: what a recipe line, a planned meal, an offered grocery and the Assistant mean by a name.
import { describe, expect, it } from 'vitest';
import { groceryMatchIndex, groceryNameKey, matchFromIndex, matchGrocery } from './grocery-match';
import { canBeMade, matchIngredientToGrocery, recipeHaveCount, recipeShoppingLines } from '../recipes/recipes';
import { recipeHaveStatus } from '../recipes/have-status';
import { addSuggestedGrocery, suggestionNeeded } from './helper-brief';
import { grocerySearchAddOptions, groceryQuickAddMatches } from './groceries';
import type { GroceryItem, RecipeIngredient } from '../../types';

const item = (id: string, name: string, extra: Partial<GroceryItem> = {}) =>
  ({ id, name, deleted: false, status: 'needed', ...extra }) as GroceryItem;
const ing = (name: string, extra: Partial<RecipeIngredient> = {}) =>
  ({ id: name, recipe_id: 'r', name, item_name: null, quantity: null, unit: null, deleted: false, ...extra }) as RecipeIngredient;

describe('matchGrocery', () => {
  const items = [
    item('gone', 'Milk', { deleted: true }),
    item('milk', '  milk '),
    item('milk2', 'MILK'),
    item('eggs', 'Eggs'),
    item('blank', ''),
    item('half-synced', undefined as unknown as string),
  ];

  it('ignores case and spaces, skips deleted and nameless rows, and takes the first live match', () => {
    expect(matchGrocery('Milk', items)?.id).toBe('milk');
    expect(matchGrocery(' MILK', items)?.id).toBe('milk');
    for (const name of ['', '   ', null, 'bread']) expect(matchGrocery(name, items), String(name)).toBeNull();
  });

  it.each([
    ['egg', 'Eggs'], ['Tomatoes', 'tomato'], ['cherry', 'Cherries'], ['loaf', 'Loaves'], ['bay leaf', 'Bay leaves'],
    ['cookie', 'Cookies'], ['cheese', 'Cheeses'], ['potato', 'Potatoes'], ['radish', 'Radishes'],
  ])('one name for %s and %s', (a, b) => {
    expect(groceryNameKey(a)).toBe(groceryNameKey(b));
  });

  it.each([['Egg', 'Eggplant'], ['Water', 'Watermelon'], ['Ham', 'Shampoo'], ['Butter', 'Peanut butter'], ['Rice', 'Rice vinegar']])(
    'keeps %s and %s apart',
    (a, b) => expect(matchGrocery(a, [item('x', b)])).toBeNull(),
  );

  it('the same spelling wins over its plural', () => {
    expect(matchGrocery('Egg', [item('many', 'Eggs'), item('one', 'egg')])?.id).toBe('one');
  });

  it('sees a new list as new, and reads the same list once', () => {
    expect(matchGrocery('bread', items)).toBeNull();
    expect(matchGrocery('bread', [...items, item('bread', 'Bread')])?.id).toBe('bread');
    expect(groceryMatchIndex(items)).toBe(groceryMatchIndex(items));
    expect(matchFromIndex('egg', groceryMatchIndex(items))?.id).toBe('eggs');
  });
});

describe('every surface matches the same way', () => {
  const have = [item('eggs', 'Eggs', { status: 'have' })];

  it('an "egg" line finds the Eggs in the cupboard, in a recipe and on its card', () => {
    expect(matchIngredientToGrocery('egg', have)?.id).toBe('eggs');
    expect(recipeHaveCount([ing('egg')], have)).toMatchObject({ have: 1 });
    expect(recipeHaveStatus([ing('egg')], groceryMatchIndex(have))).toMatchObject({ have: 1 });
    expect(recipeShoppingLines([ing('egg')], have, 'Cake')).toEqual([]);
  });

  it('quick add and an offered grocery find the item instead of making a second one', () => {
    expect(groceryQuickAddMatches(have, [], 'egg').exact?.id).toBe('eggs');
    expect(grocerySearchAddOptions(have, [], 'egg').addName).toBeNull();
    expect(addSuggestedGrocery({ groupId: 'g', suggestion: { name: 'Egg' }, items: have, createdBy: null })).toMatchObject({
      patch: { id: 'eggs', changes: { status: 'needed' } },
    });
    expect(suggestionNeeded('egg', [item('eggs', 'Eggs')])).toBe(true);
  });

  it.each([['have', true], ['bought', true], ['needed', false]] as const)('an item that is %s counts as in stock: %s, everywhere', (status, inStock) => {
    const list = [item('rice', 'Rice', { status })];
    const lines = [ing('rice')];
    expect(recipeHaveCount(lines, list).have).toBe(inStock ? 1 : 0);
    expect(recipeHaveStatus(lines, groceryMatchIndex(list)).have).toBe(inStock ? 1 : 0);
    expect(canBeMade(lines, list)).toBe(inStock);
    expect(recipeShoppingLines(lines, list, 'Paella')).toHaveLength(inStock ? 0 : 1);
  });
});
