'use client';

// What every recipe screen reads and writes: the recipe, ingredient and (with
// Groceries on) shopping list stores, the household's staples and taught
// names, and the writes that touch more than one of them. The Recipes list
// (use-recipes-page.ts) and a recipe's own page (use-recipe-page.ts) build on
// it, on web and phone.

import { useMemo } from 'react';
import { use$ } from '@legendapp/state/react';
import type { Observable } from '@legendapp/state';
import type { GroceryItem, Recipe, RecipeIngredient, RecipeStep } from '../../types';
import { groceryItems$, recipeIngredients$, recipes$ } from '../../data/stores';
import { useReconnectSync, useStoreHelpers } from '../../data/create-group-store';
import { useRows } from '../../data/use-rows';
import { useStoreLoaded } from '../../data/use-store-loaded';
import { useModules } from '../../modules-store';
import { feel } from '../../feel';
import { groceryStatusPatch } from '../groceries/grocery-items';
import { buildNeededGroceryItem, recipeNoteFor } from './recipes';
import { recipeSteps } from './steps';
import type { NewIngredientItem } from './use-recipe-form';
import { useRecipeMatch } from './use-recipe-match';
import { useRecipeWrites } from './use-recipe-writes';

export function useRecipeBook(groupId: string | null | undefined, currentUserId: string | null | undefined) {
  const modules = useModules();
  // Have/need, "Can make now" and every grocery write need Recipes and
  // Groceries (module-features.ts). Off means the shopping list isn't read.
  const groceriesLinked = modules.feature('recipes.groceries');
  const gid = groupId ?? undefined;

  const recs$ = recipes$(gid);
  const ings$ = recipeIngredients$(gid);
  const items$ = groceryItems$(groceriesLinked ? gid : undefined);
  useReconnectSync(recs$);
  useReconnectSync(ings$);
  useReconnectSync(items$);
  const loaded = useStoreLoaded(...(groceriesLinked ? [recs$, ings$, items$] : [recs$, ings$]));

  const { patchRow: patchRecipe } = useStoreHelpers(recs$, currentUserId);
  const { patchRow: patchIngredient, softDeleteRow: removeIngredient } = useStoreHelpers(ings$, currentUserId);
  const { writeRow: writeGrocery, patchRow: patchGrocery } = useStoreHelpers(items$, currentUserId);
  const writes = useRecipeWrites(gid, currentUserId);
  // Recipes v2 R5: staples are always in stock and never go on the list.
  const match = useRecipeMatch(gid, currentUserId);

  const allIngredients = useRows<RecipeIngredient>(ings$);
  const groceryItems = useRows<GroceryItem>(items$);

  /** Puts an ingredient on the shopping list under `name` and links the two. */
  const addItemFor = (recipe: Pick<Recipe, 'id' | 'title'>, ingredient: RecipeIngredient, input: Omit<NewIngredientItem, 'status'> & Partial<Pick<NewIngredientItem, 'status'>>) => {
    const name = input.name.trim();
    if (!gid || !name) return;
    writeGrocery(
      buildNeededGroceryItem({
        groupId: gid,
        name,
        recipeNote: recipeNoteFor(ingredient, recipe.title),
        recipeSourceId: recipe.id,
        createdBy: currentUserId ?? null,
        quantity: input.quantity,
        unit: input.unit,
        status: input.status,
      }),
    );
    if (ingredient.item_name !== name) patchIngredient(ingredient.id, { item_name: name });
  };

  /** Have to Need, or back, on the matched grocery item. */
  const toggleItem = (item: GroceryItem) => {
    feel(item.status === 'have' ? 'select' : 'tick');
    patchGrocery(item.id, groceryStatusPatch(item.status === 'have' ? 'needed' : 'have'));
  };

  return {
    groupId: gid,
    recipes$: recs$,
    groceriesLinked,
    toTryOn: modules.server('recipes.to-try'),
    photosOn: modules.server('recipes.photos'),
    stepsOn: modules.server('recipes.steps'),
    nutritionOn: modules.server('recipes.nutrition'),
    loaded,
    allIngredients,
    groceryItems,
    match,
    /** Household staples, which count as have. Undefined while Groceries is off. */
    staples: groceriesLinked ? match.staples : undefined,
    ...writes,
    patchRecipe,
    patchIngredient,
    removeIngredient,
    writeGrocery,
    patchGrocery,
    addItemFor,
    toggleItem,
  };
}

/** One live recipe, or null while it is missing or deleted. */
export function useRecipeRow(recs$: ReturnType<typeof recipes$>, recipeId: string): Recipe | null {
  return use$(() => {
    const row = ((recs$ as Observable<Record<string, Recipe>>).get() ?? {})[recipeId];
    return row && !row.deleted ? row : null;
  });
}

/**
 * The recipe's steps. Keyed on the method fields: a saved edit changes the row
 * in place, so the recipe object itself can stay the same.
 */
export function useRecipeStepList(recipe: Recipe | null): RecipeStep[] {
  const method = recipe?.instructions;
  const structured = recipe?.steps;
  const has = !!recipe;
  return useMemo(
    () => (has ? recipeSteps({ instructions: method ?? null, steps: structured }) : []),
    [has, method, structured],
  );
}
