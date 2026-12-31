'use client';

// A recipe's "Per serving" card and its sheet, on web and phone: the four
// numbers to type, and one estimate from the ingredients for the asking (it
// uses one AI read, so nothing asks by itself). An estimate fills the sheet;
// a number changed after that makes them the person's own.

import { useRef, useState } from 'react';
import { AI_TIMEOUT_MS, type ApiClient } from '../../api-client';
import { appToast } from '../../app-toast';
import { errorText } from '../../error-text';
import { feel } from '../../feel';
import { useItemForm } from '../../hooks/use-item-form';
import type { Recipe, RecipeIngredient } from '../../types';
import { cleanNutrition, ingredientLine, NUTRITION_FIELDS, nutritionCard, typedAmount, withBasis, type NutritionField, type NutritionSource } from './nutrition';

type NutritionForm = Record<NutritionField, string> & { from: NutritionSource; basis?: string };

const formOf = (value: unknown): NutritionForm => {
  const n = cleanNutrition(value);
  const text = (v: number | null | undefined) => (v == null ? '' : String(v));
  return { kcal: text(n?.kcal), protein_g: text(n?.protein_g), carbs_g: text(n?.carbs_g), fat_g: text(n?.fat_g), from: n?.from ?? 'hand', basis: n?.basis };
};

/** What the estimate is asked with. */
export interface NutritionQuestion {
  title: string;
  servings: number | null;
  ingredients: string[];
}

export function useRecipeNutrition({
  on,
  api,
  recipe,
  ingredients,
  save,
}: {
  /** The server keeps the numbers (recipes.nutrition). */
  on: boolean;
  api: ApiClient;
  recipe: Recipe | null | undefined;
  ingredients: readonly RecipeIngredient[];
  save: (patch: Pick<Recipe, 'nutrition'>) => void;
}) {
  const [open, setOpen] = useState(false);
  const [estimating, setEstimating] = useState(false);
  const { form, set, changed } = useItemForm(open, () => formOf(recipe?.nutrition));

  // The estimate that the sheet waits for. Typing or closing drops it, so a late answer never goes over what the person did meanwhile.
  const asked = useRef(0);
  const drop = () => {
    asked.current += 1;
    setEstimating(false);
  };
  const close = () => {
    drop();
    setOpen(false);
  };

  const estimate = async () => {
    if (!recipe || estimating) return;
    const mine = (asked.current += 1);
    setEstimating(true);
    try {
      const question: NutritionQuestion = {
        title: recipe.title,
        servings: recipe.servings,
        ingredients: ingredients.map(ingredientLine),
      };
      const answer = cleanNutrition(await api.json('/api/recipe-nutrition', { method: 'POST', body: JSON.stringify(question) }, { timeoutMs: AI_TIMEOUT_MS }), 'estimate');
      if (asked.current !== mine) return;
      if (!answer) throw new Error('Could not work the numbers out from these ingredients.');
      set(formOf(withBasis(answer, recipe.servings, ingredients)));
    } catch (err) {
      if (asked.current === mine) appToast.error(errorText(err, 'Could not work the numbers out.'));
    } finally {
      if (asked.current === mine) setEstimating(false);
    }
  };

  const numbers = cleanNutrition(form, form.from);
  const has = !!cleanNutrition(recipe?.nutrition);
  const done = (nutrition: Recipe['nutrition']) => {
    feel('commit');
    save({ nutrition });
    close();
  };

  return {
    /** The "Per serving" card, or null when the recipe has no numbers. */
    card: on && recipe ? nutritionCard(recipe, ingredients) : null,
    /** No numbers yet: the page offers the way to them. */
    canAdd: on && !!recipe && !recipe.draft && !has,
    openSheet: () => setOpen(true),
    sheet: {
      open,
      onClose: close,
      title: 'Per serving',
      fields: NUTRITION_FIELDS.map((f) => ({
        id: f.id,
        label: f.label,
        unit: f.unit,
        value: form[f.id],
        onChangeText: (text: string) => {
          const typed = typedAmount(text, f.max);
          if (typed == null) return;
          drop();
          set({ [f.id]: typed, from: 'hand', basis: undefined } as Partial<NutritionForm>);
        },
      })),
      canEstimate: ingredients.length > 0,
      estimating,
      estimate: () => void estimate(),
      canSave: !!numbers && !estimating,
      // Nothing changed: someone else's newer numbers stay.
      submit: () => (changed ? numbers && done(numbers) : close()),
      onRemove: has ? () => done(null) : undefined,
    },
  };
}

export type RecipeNutritionView = ReturnType<typeof useRecipeNutrition>;
