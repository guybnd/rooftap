'use client';

// Saving and deleting a recipe together with its ingredients, for every screen
// that opens the recipe sheet: the Recipes list, a recipe's own page and the
// + capture menu, on web and phone.

import { useMemo } from 'react';
import type { Recipe, RecipeIngredient } from '../../types';
import { useStoreHelpers } from '../../data/create-group-store';
import { recipeIngredients$, recipes$ } from '../../data/stores';
import { readableRows } from '../../data/use-rows';
import { dialog } from '../../dialog-store';

export function useRecipeWrites(groupId: string | null | undefined, currentUserId: string | null | undefined) {
  const ings$ = recipeIngredients$(groupId);
  const recipes = useStoreHelpers(recipes$(groupId), currentUserId ?? null);
  const ingredients = useStoreHelpers(ings$, currentUserId ?? null);
  return useMemo(() => {
    /**
     * Writes a new or edited recipe and its ingredients. Only the ingredients
     * in `removed` go: one that someone else added meanwhile is not in the
     * list, and stays.
     */
    const saveRecipe = (recipe: Recipe, lines: readonly RecipeIngredient[], removed: readonly string[] = []) => {
      recipes.writeRow(recipe);
      lines.forEach(ingredients.writeRow);
      removed.forEach(ingredients.softDeleteRow);
    };
    const removeRecipe = (id: string) => {
      for (const line of readableRows<RecipeIngredient>(ings$.peek())) if (line.recipe_id === id) ingredients.softDeleteRow(line.id);
      recipes.softDeleteRow(id);
    };
    /** Asks, then deletes the recipe and its ingredients. Resolves true when it went. */
    const confirmRemoveRecipe = async (recipe: Pick<Recipe, 'id' | 'title'>) => {
      const yes = await dialog.confirm({
        title: `Delete "${recipe.title}"?`,
        message: 'This removes the recipe and its ingredients.',
        destructive: true,
      });
      if (yes) removeRecipe(recipe.id);
      return yes;
    };
    return { saveRecipe, removeRecipe, confirmRemoveRecipe };
  }, [recipes, ingredients, ings$]);
}
