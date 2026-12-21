// A recipe's have/need numbers, computed once per row instead of once per
// question. recipeHaveCount and canBeMade each scan the grocery list for every
// ingredient (matchIngredientToGrocery is a linear find), and screens asked
// both, per recipe, on every render. These helpers give the same answers from
// one pass over the ingredients and one index of the grocery list.
import type { GroceryItem, RecipeIngredient } from '../../types';
import { ingredientMatchKey, norm } from './recipes';
import { isStaple } from './scan-match';

/**
 * The grocery list keyed by normalized name: the first live item per name,
 * which is the item matchIngredientToGrocery's `find` returns.
 */
export type GroceryMatchIndex = ReadonlyMap<string, GroceryItem>;

export function groceryMatchIndex(items: readonly GroceryItem[]): GroceryMatchIndex {
  const index = new Map<string, GroceryItem>();
  for (const item of items) {
    if (item.deleted) continue;
    const n = norm(item.name);
    if (!index.has(n)) index.set(n, item);
  }
  return index;
}

/** matchIngredientToGrocery(name, items), looked up in groceryMatchIndex(items). */
export function matchFromIndex(name: string, index: GroceryMatchIndex): GroceryItem | null {
  const n = norm(name);
  if (!n) return null;
  return index.get(n) ?? null;
}

export interface RecipeHaveStatus {
  /** recipeHaveCount().have */
  have: number;
  /** recipeHaveCount().total */
  total: number;
  /** canBeMade(): at least one ingredient, and every one is had or a staple. */
  canMake: boolean;
}

/** recipeHaveCount and canBeMade in one pass. */
export function recipeHaveStatus(
  ingredients: readonly RecipeIngredient[],
  index: GroceryMatchIndex,
  staples?: ReadonlySet<string>,
): RecipeHaveStatus {
  const withStaples = !!staples && staples.size > 0;
  let have = 0;
  let total = 0;
  for (const ing of ingredients) {
    if (ing.deleted) continue;
    total++;
    const key = ingredientMatchKey(ing);
    if (withStaples && (isStaple(key, staples) || isStaple(ing.name, staples))) have++;
    else if (matchFromIndex(key, index)?.status === 'have') have++;
  }
  return { have, total, canMake: total > 0 && have === total };
}

/** Each recipe's status, for a list screen: one grocery index for all rows. */
export function recipeHaveStatusById(
  recipeIds: Iterable<string>,
  ingredientsByRecipe: ReadonlyMap<string, readonly RecipeIngredient[]>,
  items: readonly GroceryItem[],
  staples?: ReadonlySet<string>,
): Map<string, RecipeHaveStatus> {
  const index = groceryMatchIndex(items);
  const out = new Map<string, RecipeHaveStatus>();
  for (const id of recipeIds) {
    if (out.has(id)) continue;
    out.set(id, recipeHaveStatus(ingredientsByRecipe.get(id) ?? [], index, staples));
  }
  return out;
}

/** Two sets with the same members. Lets a screen keep one staples set while its contents stay put. */
export function sameMembers(a: ReadonlySet<string> | undefined, b: ReadonlySet<string> | undefined): boolean {
  if (a === b) return true;
  if (!a || !b || a.size !== b.size) return false;
  for (const v of a) if (!b.has(v)) return false;
  return true;
}
